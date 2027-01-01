import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enrichBookmark, type EnrichDeps } from './index.js'
import { AiError } from './openrouter.js'

const url = 'https://www.x.com/a'
const ctx = { categories: [{ id: 'u1', name: 'Apps', order: 1 }], config: { apiKey: 'k', model: 'm' } }
const icon = { dataUrl: 'data:image/png;base64,AA', mime: 'image/png', source: 'site-image' as const }
const page = { title: 'X | Eslogan', description: 'Desc', siteName: 'X Inc', icons: [] }

const deps = (over: Partial<EnrichDeps> = {}): EnrichDeps => ({
  fetcher: async (target) => ({ finalUrl: target, mime: 'text/html', body: Buffer.from('<title>Del servidor</title>') }),
  infer: async () => ({ name: 'X', subtitle: 'Una app', categoryId: 'u1', iconQuery: 'x app' }),
  findIcon: async () => icon,
  ...over
})
const fail = async () => { throw new Error('caído') }

test('devuelve los datos de la IA y el icono', async () => {
  assert.deepEqual(await enrichBookmark({ url }, ctx, deps()), {
    name: 'X', subtitle: 'Una app', categoryId: 'u1', icon, warnings: []
  })
})

test('con datos de la extensión no descarga la página', async () => {
  let seen = ''
  await enrichBookmark({ url, page }, ctx, deps({ fetcher: fail, infer: async (input) => {
    seen = input.page.title
    return { name: 'X', subtitle: '', categoryId: null, iconQuery: '' }
  } }))
  assert.equal(seen, 'X | Eslogan')
})

test('si la página no se puede leer, avisa y la IA recibe la URL', async () => {
  let seen = ''
  const result = await enrichBookmark({ url }, ctx, deps({ fetcher: fail, infer: async (input) => {
    seen = input.url
    return { name: 'X', subtitle: '', categoryId: null, iconQuery: '' }
  } }))
  assert.equal(seen, url)
  assert.deepEqual(result.warnings.map((w) => w.code), ['PAGE_UNREACHABLE'])
})

test('si falla la IA usa los datos de la página', async () => {
  const result = await enrichBookmark({ url, page }, ctx, deps({ infer: async () => { throw new AiError('AI_NO_CREDIT') } }))
  assert.equal(result.name, 'X | Eslogan')
  assert.equal(result.subtitle, 'Desc')
  assert.equal(result.categoryId, null)
  assert.deepEqual(result.icon, icon)
  assert.deepEqual(result.warnings, [{ code: 'AI_NO_CREDIT', message: 'Tu cuenta de OpenRouter no tiene saldo' }])
})

test('si falla todo queda el dominio', async () => {
  const result = await enrichBookmark({ url }, ctx, deps({ fetcher: fail, infer: fail, findIcon: fail }))
  assert.equal(result.name, 'x.com')
  assert.equal(result.icon, null)
  assert.deepEqual(result.warnings.map((w) => w.code), ['PAGE_UNREACHABLE', 'AI_FAILED'])
})

test('busca el icono por producto, nombre y sitio, sin vacíos', async () => {
  let names: string[] = []
  const capture: EnrichDeps['findIcon'] = async (list) => { names = list; return null }
  await enrichBookmark({ url, page }, ctx, deps({ findIcon: capture }))
  assert.deepEqual(names, ['x app', 'X', 'X Inc'])
  await enrichBookmark({ url }, ctx, deps({ findIcon: capture, infer: async () => ({ name: 'X', subtitle: '', categoryId: null, iconQuery: '' }) }))
  assert.deepEqual(names, ['X'])
})
