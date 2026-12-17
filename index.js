/**
 * Host-side file mutations for the sidebar. The official workspaceFiles
 * service supplies the Session lookup and remains responsible for reads.
 */
import { LocalFileSystem } from '@deepseek-ai/dsh-fs-local'
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import z from '@deepseek-ai/schemastery'
import { Buffer } from 'node:buffer'
import { link, mkdir, rename, rm, unlink } from 'node:fs/promises'

const NAMESPACE = 'workspaceFilesWrite'
const PACKAGE = 'dsh-workspace-files'
const MIB = 1024 * 1024

export const Config = z.object({
  maxUploadMiB: z.number().step(1).min(1).max(200).default(20),
})

function codec(typeSymbol, validate) {
  return {
    mode: 'strict',
    typeSymbol,
    create: () => ({ parse(value) {
      if (!validate(value)) throw new TypeError(`Invalid ${typeSymbol}`)
      return value
    } }),
  }
}

const stringCodec = codec('dsh-workspace-files#String', value => typeof value === 'string' && value.length > 0)
const sessionCodec = codec('@deepseek-ai/dsh-session/types#SessionId', value => typeof value === 'string' && value.length > 0)
const base64Codec = codec('dsh-workspace-files#Base64', value => typeof value === 'string')
const booleanCodec = codec('dsh-workspace-files#Boolean', value => typeof value === 'boolean')
const scopeParameter = {
  name: 'scope', wire: 'workspaceFileScopeId', source: 'lookup',
  lookup: 'workspaceFileScope', codec: sessionCodec,
}
const pathParameter = name => ({ name, wire: name, source: 'json', codec: stringCodec })
const parameter = (name, valueCodec) => ({ name, wire: name, source: 'json', codec: valueCodec })

const descriptors = [
  ['uploadLimits', []],
  ['writeFile', [scopeParameter, pathParameter('path'), parameter('data', base64Codec)]],
  ['makeDirectory', [scopeParameter, pathParameter('path')]],
  ['move', [scopeParameter, pathParameter('from'), pathParameter('to')]],
  ['deleteEntry', [scopeParameter, pathParameter('path'), parameter('recursive', booleanCodec)]],
].map(([method, parameters]) => ({
  id: `${PACKAGE}#${NAMESPACE}/${method}`,
  service: NAMESPACE,
  namespace: NAMESPACE,
  method,
  invocation: { kind: 'direct' },
  parameters,
  result: { mode: 'src-json' },
}))

function partsOf(path) {
  if (typeof path !== 'string' || path.length === 0 || path.includes('\\') || path.includes('\0')) {
    throw new Error('Invalid workspace path')
  }
  const parts = path.split('/')
  if (parts.some(part => part === '' || part === '.' || part === '..' || part.includes(':'))) {
    throw new Error('Invalid workspace path')
  }
  return parts
}

export class WorkspaceFilesWrite extends TypertRemoteService {
  constructor(ctx, config) {
    const { maxUploadMiB } = Config(config)
    super(ctx, NAMESPACE)
    this.maxUploadBytes = maxUploadMiB * MIB
  }

  uploadLimits() {
    return { maxUploadBytes: this.maxUploadBytes }
  }

  async context(scope) {
    const { ctx } = this
    if (!(ctx.fs instanceof LocalFileSystem)) throw new Error('File management requires a local workspace')
    const session = ctx.sessions.get(scope.sessionId)
    if (session === undefined) throw new Error('File management requires an active session')
    const policy = ctx.sandboxPolicy.resolve({ session })
    if (policy.mode === 'read-only') throw new Error('The session is read-only')
    const root = await ctx.fs.resolve(scope.workspaceRoot)
    const policyRoot = await ctx.fs.resolve(policy.workspaceRoot)
    if (root.targetKey !== policyRoot.targetKey) throw new Error('The session workspace has changed')
    return { root, policy, cwd: scope.workspaceRoot }
  }

  async target(context, path) {
    partsOf(path)
    const target = await this.ctx.fs.resolve(path, { cwd: context.cwd })
    if (!this.ctx.fs.contains(context.root, target) || target.targetKey === context.root.targetKey) {
      throw new Error('Path must be inside the session workspace')
    }
    // Never mutate through a symlink, including a final symlink to a file.
    let prefix = ''
    for (const part of partsOf(path)) {
      prefix = prefix === '' ? part : `${prefix}/${part}`
      const info = await this.ctx.fs.lstat(prefix, { cwd: context.cwd })
      if (info?.type === 'symlink') throw new Error('File management through symbolic links is not supported')
    }
    return target
  }

  async writeFile(scope, path, data) {
    if (typeof data !== 'string') throw new Error('Invalid Base64 file data')
    const tooLarge = () => new Error(`File exceeds the ${this.maxUploadBytes / MIB} MiB upload limit`)
    if (data.length > 4 * Math.ceil(this.maxUploadBytes / 3)) throw tooLarge()
    const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
    if (data.length % 4 !== 0 || /[^A-Za-z0-9+/]/u.test(data.slice(0, data.length - padding))) {
      throw new Error('Invalid Base64 file data')
    }
    if (data.length / 4 * 3 - padding > this.maxUploadBytes) throw tooLarge()
    const context = await this.context(scope)
    const target = await this.target(context, path)
    const bytes = Buffer.from(data, 'base64')
    await this.ctx.fs.writeBytes(target, bytes, { kind: 'createIfAbsent' }, undefined, context.policy)
    return { bytes: bytes.length }
  }

  async makeDirectory(scope, path) {
    const context = await this.context(scope)
    const target = await this.target(context, path)
    const existing = await this.ctx.fs.stat(target)
    if (existing !== undefined) {
      if (existing.type !== 'directory') throw new Error('The destination already exists and is not a directory')
      return { created: false }
    }
    await mkdir(this.ctx.fs.processPath(target))
    return { created: true }
  }

  async move(scope, from, to) {
    const fromParts = partsOf(from)
    const toParts = partsOf(to)
    if (fromParts.slice(0, -1).join('/') !== toParts.slice(0, -1).join('/')) {
      throw new Error('Only renaming within the same directory is supported')
    }
    const context = await this.context(scope)
    const source = await this.target(context, from)
    const destination = await this.target(context, to)
    const info = await this.ctx.fs.stat(source)
    if (info === undefined) throw new Error('The source no longer exists')
    if (await this.ctx.fs.lstat(to, { cwd: context.cwd }) !== undefined) throw new Error('The destination already exists')
    const sourcePath = this.ctx.fs.processPath(source)
    const destinationPath = this.ctx.fs.processPath(destination)
    if (info.type === 'directory') {
      await rename(sourcePath, destinationPath)
    } else if (info.type === 'file') {
      await link(sourcePath, destinationPath)
      try {
        await unlink(sourcePath)
      } catch (error) {
        throw new Error(`The destination was created but the source could not be removed: ${error.message}`)
      }
    } else {
      throw new Error('Only regular files and directories can be renamed')
    }
    return { moved: true }
  }

  async deleteEntry(scope, path, recursive) {
    const context = await this.context(scope)
    const target = await this.target(context, path)
    const info = await this.ctx.fs.stat(target)
    if (info === undefined) throw new Error('The target no longer exists')
    if (info.type === 'directory') {
      if (recursive !== true) throw new Error('Directory deletion requires confirmation')
      await rm(this.ctx.fs.processPath(target), { recursive: true })
    } else if (info.type === 'file') {
      await this.ctx.fs.deleteFile(target, { version: info.version }, undefined, context.policy)
    } else {
      throw new Error('Only regular files and directories can be deleted')
    }
    return { removed: true }
  }
}

export const inject = ['typert', 'fs', 'sandboxPolicy', 'sessions', 'workspaceFiles']

export function apply(ctx, config) {
  new WorkspaceFilesWrite(ctx, config)
  ctx.typert.register({
    package: PACKAGE,
    face: 'host',
    schemas: [],
    invocations: descriptors,
    model: { services: [], events: [], objects: [] },
  })
}
