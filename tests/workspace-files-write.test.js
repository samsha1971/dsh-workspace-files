import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire, registerHooks } from 'node:module'
import { runInNewContext } from 'node:vm'

const reference = process.env.DSH_REFERENCE_ROOT
const localRequire = reference ? createRequire(join(reference, 'packages', 'fs', 'fs-local', 'package.json')) : undefined
const load = (...path) => import(pathToFileURL(join(reference, ...path)).href)
if (reference) {
  const modules = {
    '@deepseek-ai/dsh-fs-local': join(reference, 'packages', 'fs', 'fs-local', 'lib', 'index.js'),
    '@deepseek-ai/dsh-typert-protocol': join(reference, 'packages', 'typert', 'protocol', 'lib', 'index.js'),
    '@deepseek-ai/schemastery': localRequire.resolve('@deepseek-ai/schemastery'),
  }
  registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === pathToFileURL(resolve('index.js')).href && modules[specifier]) {
        return { url: pathToFileURL(modules[specifier]).href, shortCircuit: true }
      }
      return next(specifier, context)
    },
  })
}

const local = reference
  ? await import(pathToFileURL(join(reference, 'packages', 'fs', 'fs-local', 'lib', 'index.js')).href)
  : await import('@deepseek-ai/dsh-fs-local')
const { Context } = await import(reference
  ? pathToFileURL(localRequire.resolve('@deepseek-ai/cordis')).href
  : '@deepseek-ai/cordis')
const plugin = await import('../index.js')
const MIB = 1024 * 1024
const base64 = bytes => Buffer.from(bytes).toString('base64')

let root, workspace, outside, ctx, service, scope, mode, session, peer, guest

before(async () => {
  root = await mkdtemp(join(tmpdir(), 'dsh-workspace-files-test-'))
  workspace = join(root, 'workspace')
  outside = join(root, 'outside')
  await mkdir(workspace)
  await mkdir(outside)
  ctx = new Context()
  await ctx.plugin(local.LocalFileSystem, { cwd: workspace })
  session = { id: 'session' }
  mode = 'workspace-write'
  ctx.provide('sessions', { get: id => id === session.id ? session : undefined })
  ctx.provide('sandboxPolicy', { resolve: () => ({ mode, workspaceRoot: workspace }) })
  scope = { sessionId: session.id, workspaceRoot: workspace }
  if (reference) {
    const registry = await load('packages', 'typert', 'registry', 'lib', 'types', 'index.js')
    const access = await load('packages', 'api', 'remote-access', 'lib', 'types', 'index.js')
    const gateway = await load('packages', 'api', 'gateway', 'lib', 'types', 'index.js')
    const connection = await load('packages', 'client', 'connection', 'lib', 'types', 'index.js')
    const { Peer } = await load('packages', 'client', 'connection', 'lib', 'types', 'peer.js')
    await ctx.plugin(registry.default)
    await ctx.plugin(access.default)
    await ctx.plugin({ apply: host => connection.apply(host) })
    await ctx.plugin(gateway.default)
    ctx.provide('workspaceFiles', {})
    ctx.typert.lookups.register('workspaceFileScope', {
      parameter: 'workspaceFileScope', wire: 'workspaceFileScopeId', resource: 'session',
      hostTypeSymbol: '@deepseek-ai/dsh-api-workspace-files#WorkspaceFileScope',
      wireTypeSymbol: '@deepseek-ai/dsh-session/types#SessionId',
      resolve: id => id === session.id ? scope : undefined,
    })
    await ctx.plugin(plugin)
    service = ctx.workspaceFilesWrite
    peer = new Peer(ctx, { principal: { kind: 'owner' } })
    guest = new Peer(ctx, { principal: { kind: 'test-guest', guest: 'untrusted' } })
  } else {
    service = new plugin.WorkspaceFilesWrite(ctx)
  }
})

test('registers a callable, session-scoped Gateway endpoint with strict input validation', { skip: !reference }, async () => {
  const invoke = (method, args) => ctx.typertGateway.invoke({
    peer, namespace: 'workspaceFilesWrite', method, args,
  })
  await invoke('writeFile', { workspaceFileScopeId: 'session', path: 'gateway.bin', data: base64([0, 255]) })
  assert.deepEqual(await readFile(join(workspace, 'gateway.bin')), Buffer.from([0, 255]))
  await assert.rejects(invoke('writeFile', { workspaceFileScopeId: 'session', path: 'invalid.bin', data: '*==A' }), /Invalid Base64/)
  await assert.rejects(invoke('deleteEntry', { workspaceFileScopeId: 'missing', path: 'gateway.bin', recursive: false }))
  await assert.rejects(ctx.typertGateway.invoke({
    peer: guest, namespace: 'workspaceFilesWrite', method: 'deleteEntry',
    args: { workspaceFileScopeId: 'session', path: 'gateway.bin', recursive: false },
  }), /access denied/)
})

test('uploads exactly 20 MiB through the browser HTTP RPC and rejects the next byte', { skip: !reference }, async () => {
  let moduleDefinition
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  runInNewContext(source, {
    window: { __ModuleLoader__: { load: definition => { moduleDefinition = definition } } },
    document: { body: {}, getElementById: () => ({}), querySelectorAll: () => [] },
    MutationObserver: class { observe() {} disconnect() {} },
  })

  const clientPlugin = moduleDefinition.factory(() => ({
    createElement: () => ({}), useEffect() {}, useRef() {}, useState() {},
  }))
  const registry = await load('packages', 'typert', 'registry', 'lib', 'types', 'index.js')
  const client = await load('packages', 'api', 'gateway', 'lib', 'types', 'client', 'index.js')
  const { createWebConnectionRpc } = await load('packages', 'client', 'connection', 'lib', 'types', 'client', 'rpc.js')
  const handler = ctx.connection.createSharedFetchHandler('/api')
  const rpc = createWebConnectionRpc((url, init) => handler.fetch(new Request(new URL(url, 'https://harness.test/'), init), peer))
  const clientCtx = new Context()
  await clientCtx.plugin(registry.default)
  clientCtx.provide('connection', {
    interactions: 'none',
    generation: { getSnapshot: () => undefined },
    rpc: {
      open() { throw new Error('Unexpected stream') },
      call: rpc.call,
    },
  })
  const { promise: sidebar, resolve: registerSidebar } = Promise.withResolvers()
  clientCtx.provide('locale', { bind: () => value => value, register() {} })
  clientCtx.provide('slots', {
    inject(_name, register) { register() },
    register(options) {
      if (options.name === 'sidebar.footer.action') registerSidebar(options.inject())
    },
  })
  for (const name of ['conversation', 'sessions', 'sidebarRight', 'remote.workspaceFiles']) {
    clientCtx.provide(name, {})
  }
  try {
    await clientCtx.plugin(client)
    await clientCtx.plugin(clientPlugin)
    const { manage } = await sidebar
    const bytes = Buffer.alloc(20 * MIB, 255)
    bytes[0] = 0
    assert.deepEqual(await manage.uploadLimits(), { maxUploadBytes: bytes.length })
    assert.deepEqual(await manage.write('session', 'client.bin', base64(bytes)), { bytes: bytes.length })
    assert.deepEqual(await readFile(join(workspace, 'client.bin')), bytes)
    await assert.rejects(manage.write('session', 'too-large.bin', base64(Buffer.alloc(bytes.length + 1))), /20 MiB/)
  } finally {
    await clientCtx.fiber.dispose()
  }
})

test('sidebar uploads nested files and renames without a native prompt', async () => {
  let definition
  const calls = []
  const states = []
  let stateIndex = 0
  let component
  let face
  const fakeWindow = {
    __ModuleLoader__: { load: value => { definition = value } },
    prompt() { throw new Error('Native prompts are unavailable') },
    confirm: () => true,
  }
  runInNewContext(await readFile(new URL('../client.js', import.meta.url), 'utf8'), {
    window: fakeWindow,
    FileReader: class {
      readAsDataURL(file) {
        this.result = 'data:application/octet-stream;base64,' + base64(file.bytes)
        this.onload()
      }
    },
  })
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useEffect() {},
    useRef: value => ({ current: value }),
    useState(initial) {
      const index = stateIndex++
      const value = index === 3
        ? { kind: 'ready', listing: { path: '', entries: [{ name: 'sample.bin', type: 'file' }, { name: 'untouched', type: 'directory' }] } }
        : typeof initial === 'function' ? initial() : initial
      const current = index in states ? states[index] : value
      return [current, next => { states[index] = typeof next === 'function' ? next(index in states ? states[index] : value) : next }]
    },
  }
  const clientPlugin = definition.factory(name => {
    if (name === 'react') return react
    if (name === '@deepseek-ai/dsh-client-ui-primitives/client') return new Proxy({}, { get: (_, icon) => icon })
    throw new Error(`Unexpected client dependency: ${name}`)
  })
  const remote = {
    async uploadLimits() { return { ok: true, value: { maxUploadBytes: 32 * MIB } } },
    async makeDirectory(...args) { calls.push(['mkdir', ...args]); return { ok: true, value: { created: true } } },
    async writeFile(...args) { calls.push(['write', ...args]); return { ok: true, value: {} } },
    async move(...args) {
      calls.push(['move', ...args])
      if (args[2] === 'existing.bin') return { ok: false, error: { message: 'Destination already exists' } }
      return { ok: true, value: {} }
    },
    async deleteEntry(...args) { calls.push(['delete', ...args]); return { ok: true, value: {} } },
  }
  const mock = {
    locale: { bind: () => value => value },
    effect() {},
    inject(dependencies, callback) {
      if (dependencies.includes('conversation')) callback(this)
    },
    sessions: {
      binding: () => undefined,
      list: { getSnapshot: () => ({ byId: { session: { cwd: workspace } } }) },
    },
    sidebarRight: { mounted: { getSnapshot: () => 'session', subscribe: () => () => {} } },
    remote: { workspaceFilesWrite: remote },
    slots: {
      inject(_slot, action) { action() },
      register(options, value) {
        if (options.name === 'sidebar.footer.action') {
          component = value
          face = options.inject()
        }
      },
    },
  }
  clientPlugin.apply(mock)
  const flatten = node => Array.isArray(node) ? node.flatMap(flatten) : node && typeof node === 'object'
    ? [node, ...(node.children || []).flatMap(flatten)]
    : []
  const render = () => {
    stateIndex = 0
    return flatten(component({ ...face, wide: true, t: (key, values) => values ? `${key} (${values.limit})` : key }))
  }
  const folderInput = render().find(node => node.type === 'input' && node.props.webkitdirectory === '')
  assert.ok(folderInput)
  folderInput.props.onChange({ target: { value: 'selected', files: [
    { name: 'good.bin', webkitRelativePath: 'selected/sub/good.bin', size: 2, bytes: [0, 255] },
    { name: 'large.bin', webkitRelativePath: 'selected/large.bin', size: 32 * MIB + 1 },
  ] } })
  for (let i = 0; i < 20 && states[5] !== false; i++) await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls, [
    ['mkdir', 'session', 'selected'], ['mkdir', 'session', 'selected/sub'],
    ['write', 'session', 'selected/sub/good.bin', 'AP8='],
  ])
  assert.match(states[6], /selected\/large\.bin: manage\.tooLarge \(32\)/)
  const button = label => render().find(node => node.type === 'button' && node.props['aria-label'] === label)
  const renameInput = () => render().find(node => node.type === 'input' && node.props['aria-label'] === 'manage.renamePrompt')
  const submitRename = () => render().find(node => node.type === 'form' && node.props.className === 'wfd-row-rename').props.onSubmit({ preventDefault() {} })
  button('manage.rename: sample.bin').props.onClick()
  assert.equal(renameInput().props.value, 'sample.bin')
  button('manage.cancel').props.onClick()
  assert.equal(renameInput(), undefined)
  assert.equal(calls.length, 3)
  button('manage.rename: sample.bin').props.onClick()
  renameInput().props.onChange({ target: { value: 'existing.bin' } })
  submitRename()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(renameInput().props.value, 'existing.bin')
  assert.equal(render().find(node => node.props.role === 'alert').children[0], 'Destination already exists')
  renameInput().props.onChange({ target: { value: 'renamed.bin' } })
  submitRename()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(renameInput(), undefined)
  assert.equal(button('manage.rename: sample.bin'), undefined)
  assert.ok(button('manage.rename: renamed.bin'))
  assert.ok(button('manage.rename: untouched'))
  button('manage.delete: renamed.bin').props.onClick()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls.slice(3), [
    ['move', 'session', 'sample.bin', 'existing.bin'],
    ['move', 'session', 'sample.bin', 'renamed.bin'],
    ['delete', 'session', 'renamed.bin', false],
  ])
  button('manage.mkdir').props.onClick()
  const mkdirInput = () => render().find(node => node.type === 'input' && node.props['aria-label'] === 'manage.folderName')
  assert.ok(mkdirInput())
  mkdirInput().props.onChange({ target: { value: '../invalid' } })
  render().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(render().find(node => node.props.role === 'alert').children[0], 'manage.invalidName')
  mkdirInput().props.onChange({ target: { value: 'created-folder' } })
  render().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(calls.slice(6), [
    ['mkdir', 'session', 'created-folder'],
  ])
})

after(async () => {
  await ctx?.fiber.dispose()
  if (root) await rm(root, { recursive: true, force: true })
})

test('writes bytes, refuses overwrite, and renames binary files', async () => {
  await service.makeDirectory(scope, 'folder')
  assert.deepEqual(await service.makeDirectory(scope, 'folder'), { created: false })
  await service.writeFile(scope, 'folder/file.bin', base64([0, 255, 13, 10]))
  await assert.rejects(service.writeFile(scope, 'folder/file.bin', base64([42])))
  await service.move(scope, 'folder/file.bin', 'folder/renamed.bin')
  assert.deepEqual(await readFile(join(workspace, 'folder', 'renamed.bin')), Buffer.from([0, 255, 13, 10]))
  await writeFile(join(workspace, 'folder', 'existing.bin'), 'keep')
  await assert.rejects(service.move(scope, 'folder/renamed.bin', 'folder/existing.bin'), /already exists/)
  assert.equal(await readFile(join(workspace, 'folder', 'existing.bin'), 'utf8'), 'keep')
  await service.deleteEntry(scope, 'folder', true)
})

test('rejects invalid paths, root deletion, invalid data, and read-only sessions', async () => {
  for (const path of ['..', '../outside/file', '/absolute', 'folder/../file', 'C:/file', '']) {
    await assert.rejects(service.writeFile(scope, path, base64([1])), /Invalid workspace path/)
  }
  await assert.rejects(service.writeFile(scope, 'bad', 'AQ==='), /Invalid Base64 file data/)
  await assert.rejects(service.deleteEntry(scope, '.', true))
  mode = 'read-only'
  await assert.rejects(service.makeDirectory(scope, 'blocked'), /read-only/)
  mode = 'workspace-write'
  await assert.rejects(service.makeDirectory({ ...scope, sessionId: 'missing' }, 'blocked'), /active session/)
})

test('enforces a configured upload limit on decoded bytes, including shared encoded lengths', async () => {
  const configuredCtx = new Context()
  try {
    configuredCtx.provide('fs', ctx.fs)
    configuredCtx.provide('sessions', ctx.sessions)
    configuredCtx.provide('sandboxPolicy', ctx.sandboxPolicy)
    const configured = new plugin.WorkspaceFilesWrite(configuredCtx, { maxUploadMiB: 1 })
    const atLimit = base64(Buffer.alloc(MIB))
    const overLimit = base64(Buffer.alloc(MIB + 1))
    assert.equal(atLimit.length, overLimit.length)
    assert.deepEqual(configured.uploadLimits(), { maxUploadBytes: MIB })
    await configured.writeFile(scope, 'custom-limit.bin', atLimit)
    assert.equal((await readFile(join(workspace, 'custom-limit.bin'))).length, MIB)
    await assert.rejects(configured.writeFile(scope, 'over-custom-limit.bin', overLimit), /1 MiB/)
  } finally {
    await configuredCtx.fiber.dispose()
  }
})

test('rejects directory symlinks and requires explicit recursive deletion', async t => {
  await mkdir(join(workspace, 'nested'))
  await writeFile(join(workspace, 'nested', 'file'), 'content')
  await assert.rejects(service.deleteEntry(scope, 'nested', false), /confirmation/)
  await service.move(scope, 'nested', 'renamed-folder')
  assert.equal(await readFile(join(workspace, 'renamed-folder', 'file'), 'utf8'), 'content')
  await mkdir(join(workspace, 'existing-folder'))
  await assert.rejects(service.move(scope, 'renamed-folder', 'existing-folder'), /already exists/)
  try {
    await symlink(outside, join(workspace, 'escape'), process.platform === 'win32' ? 'junction' : 'dir')
  } catch (error) {
    if (error.code !== 'EPERM') throw error
    t.diagnostic('Creating symbolic links is not permitted on this host')
    return
  }
  await assert.rejects(service.writeFile(scope, 'escape/file', base64([1])))
  await assert.rejects(service.deleteEntry(scope, 'escape', true))
})
