import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

test('client module registers under the npm package name', async () => {
  const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8')
  let definition

  runInNewContext(source, {
    window: { __ModuleLoader__: { load: value => { definition = value } } },
  })

  assert.equal(definition.id, packageJson.name)
})
