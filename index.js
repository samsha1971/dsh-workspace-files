/**
 * Host half of dsh-workspace-files.
 *
 * The Client's sidebar file manager needs mutations the official read-only
 * `workspaceFiles` Remote deliberately does not expose. This half adds one
 * sibling Remote namespace, `workspaceFilesWrite`, over the same composed
 * filesystem (`ctx.fs`) the official service uses, so every mutation inherits
 * the Session's sandbox policy and filesystem observation: a write here wakes
 * the official `changes` stream and the Client list relists by itself.
 *
 * Registration is hand-written on purpose. Official packages declare their
 * Remote surface with TypeScript decorators, and the build step turns those
 * decorators into a generated `./typert` artifact; a package authored directly
 * in JavaScript never runs that transform. `ctx.typert.register()` is the
 * documented entry for exactly this case 鈥?"hand-written wire schemas, tests,
 * non-loader compositions" 鈥?so the descriptors below are written out.
 *
 * `@deepseek-ai/*` packages ship with dsh and resolve from the installation, so
 * this bundle declares no dependency on them.
 */

import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info'
import { mkdir, rename, rm } from 'node:fs/promises'

/** The wire namespace this bundle owns. */
const NAMESPACE = 'workspaceFilesWrite'
/** The package name the Typert registry files these methods under. */
const PACKAGE = 'dsh-workspace-files'

/**
 * One source-JSON codec: the validator's pass-through branch, so a value
 * crosses the wire as plain JSON and needs neither a `create()` factory nor a
 * generated type symbol.
 */
function jsonCodec(jsonSchema) {
  return { mode: 'src-json', jsonSchema }
}

/**
 * Describe one method of this namespace.
 * @param {string} description - one line Remote consumers and the Gateway read.
 * @param {object} resultSchema - JSON Schema of the resolved value.
 * @param {object[]} parameters - parameter descriptors in call order.
 */
function method(description, resultSchema, parameters) {
  return {
    service: NAMESPACE,
    description,
    invocation: { kind: 'direct' },
    parameters,
    result: { ...jsonCodec(resultSchema), description },
    sourceLocation: { file: 'index.js', line: 1, column: 1 },
  }
}

/** A string parameter carrying its wire field. */
function text(name) {
  return { name, wire: name, source: 'json', codec: jsonCodec({ type: 'string' }) }
}

/**
 * The descriptors handed to the Typert registry.
 *
 * No method declares cancellation: the Client's calls are short filesystem
 * mutations, and the Gateway supplies its own call lifetime regardless.
 */
const METHODS = {
  [`${NAMESPACE}/writeFile`]: method(
    'Write one workspace file, replacing an existing file of the same path.',
    { type: 'object', properties: { bytes: { type: 'number' } }, required: ['bytes'] },
    [
      text('sessionId'),
      text('path'),
      {
        name: 'data',
        wire: 'data',
        source: 'json',
        codec: jsonCodec({ type: 'array', items: { type: 'number' } }),
      },
    ],
  ),
  [`${NAMESPACE}/makeDirectory`]: method(
    'Create one workspace directory, with its parents.',
    {
      type: 'object',
      properties: { created: { type: 'boolean' }, existing: { type: 'string' } },
      required: ['created'],
    },
    [text('sessionId'), text('path')],
  ),
  [`${NAMESPACE}/move`]: method(
    'Rename or move one workspace file or directory.',
    {
      type: 'object',
      properties: { moved: { type: 'boolean' }, reason: { type: 'string' } },
      required: ['moved'],
    },
    [text('sessionId'), text('from'), text('to')],
  ),
  [`${NAMESPACE}/remove`]: method(
    'Remove one workspace file, or one directory and everything below it.',
    {
      type: 'object',
      properties: { removed: { type: 'boolean' }, reason: { type: 'string' } },
      required: ['removed'],
    },
    [
      text('sessionId'),
      text('path'),
      {
        name: 'recursive',
        wire: 'recursive',
        source: 'json',
        codec: jsonCodec({ type: 'boolean' }),
      },
    ],
  ),
}

/**
 * Workspace file mutations for one Session.
 *
 * Every path arrives in the same absolute-or-workspace-relative spelling the
 * official `workspaceFiles.list` speaks; the Host resolves it against the
 * Session's workspace root it holds. Nothing here grants access the composed
 * filesystem would refuse 鈥?`ctx.fs.resolve` and the sandbox policy still
 * decide, exactly as they do for the official reads.
 */
export class WorkspaceFilesWrite {
  /**
   * @param {object} ctx - Host context carrying the composed filesystem.
   */
  constructor(ctx) {
    this.ctx = ctx
  }

  /** Write one file, replacing any existing file at that path. */
  async writeFile(sessionId, path, data) {
    const bytes = data instanceof Uint8Array ? data : Uint8Array.from(data)
    const target = await this.ctx.fs.resolve(path)
    const info = await this.ctx.fs.stat(target)
    // A guarded create needs an explicit absent observation; a write over an
    // existing file must name the version it replaces.
    const expected = info === undefined
      ? { kind: 'absent' }
      : { kind: 'present', version: info.version }
    await this.ctx.fs.writeBytes(target, bytes, expected)
    return { bytes: bytes.byteLength }
  }

  /** Create one directory, with its parents, when it is not there yet. */
  async makeDirectory(sessionId, path) {
    const target = await this.ctx.fs.resolve(path)
    const info = await this.ctx.fs.stat(target)
    if (info !== undefined) {
      if (info.type === 'directory') return { created: false }
      return { created: false, existing: info.type }
    }
    await mkdir(this.ctx.fs.processPath(target), { recursive: true })
    return { created: true }
  }

  /** Rename or move one file or directory inside the workspace. */
  async move(sessionId, from, to) {
    const source = await this.ctx.fs.resolve(from)
    const destination = await this.ctx.fs.resolve(to)
    const info = await this.ctx.fs.stat(source)
    if (info === undefined) return { moved: false, reason: 'missing' }
    if (info.type === 'directory') {
      // `moveFile` publishes a regular file; a directory rename is a plain
      // rename and stays inside the containment the resolves above enforced.
      await rename(this.ctx.fs.processPath(source), this.ctx.fs.processPath(destination))
      return { moved: true }
    }
    await this.ctx.fs.moveFile(source, destination, {})
    return { moved: true }
  }

  /** Remove one file, or one directory with everything below it. */
  async remove(sessionId, path, recursive) {
    const target = await this.ctx.fs.resolve(path)
    const info = await this.ctx.fs.stat(target)
    if (info === undefined) return { removed: false, reason: 'missing' }
    if (info.type === 'directory') {
      if (recursive !== true) return { removed: false, reason: 'directory' }
      await rm(this.ctx.fs.processPath(target), { recursive: true, force: true })
      return { removed: true }
    }
    await this.ctx.fs.deleteFile(target, { version: info.version })
    return { removed: true }
  }
}

/** The Host services this bundle needs before it activates. */
export const inject = ['typert', 'fs']

/**
 * Mount the write namespace for this profile.
 * @param {object} ctx - Host plugin context.
 */
export function apply(ctx) {
  const service = new WorkspaceFilesWrite(ctx)
  // `provide` declares and owns the property on this fiber and disposes it on
  // unload; `set` only overwrites a service another fiber already provided.
  ctx.provide(NAMESPACE, service)
  ctx.inject(['typert'], (scope) => {
    const info = createTypertRemoteInfo({ package: PACKAGE, methods: METHODS })
    // `typert.register()` takes generated schemas/invocations only; the Remote
    // surface lives behind the `remotes` view.
    scope.typert.remotes.register({ package: PACKAGE, descriptors: info.descriptors })
  })
}
