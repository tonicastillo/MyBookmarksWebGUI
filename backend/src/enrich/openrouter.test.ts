import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Category } from '../types/index.js'
import { buildRequest, inferBookmark, stripUrl } from './openrouter.js'

interface RequestShape {
  model: string
  temperature?: number
  provider?: unknown
  max_tokens: number
  reasoning: { effort: string }
  response_format: { json_schema: { strict: boolean; schema: { properties: { category: { enum: string[] } } } } }
}

const categories: Category[] = [
  { id: 'uuid-apps', name: '💾 Apps', order: 1 },
  { id: 'uuid-mac', name: 'Mac', order: 2, padreId: 'uuid-apps' }
]
const input = {
  url: 'https://x.com/a?token=secreto',
  page: { title: 'X | Lo mejor', description: 'd', siteName: 'X', icons: [] },
  categories
}
const config = { apiKey: 'sk-or-secreta', model: 'a/b' }

const respond = (status: number, body: unknown) =>
  (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as typeof fetch
const answer = (data: unknown) => respond(200, { choices: [{ message: { content: JSON.stringify(data) } }] })
const good = { name: 'X', subtitle: 'Una red', category: 'c2', iconQuery: 'x' }

test('quita credenciales, parámetros y fragmento de la URL', () => {
  assert.equal(stripUrl('https://u:p@x.com/a?token=1#z'), 'https://x.com/a')
})

test('la petición lleva referencias en lugar de ids y exige el esquema', () => {
  const request = buildRequest(input, 'a/b')
  const body = JSON.stringify(request)
  assert.ok(body.includes('💾 Apps > Mac'))
  assert.ok(!body.includes('uuid-'))
  assert.ok(!body.includes('secreto'))
  const typed = request as unknown as RequestShape
  assert.equal(typed.model, 'a/b')
  assert.equal(typed.response_format.json_schema.strict, true)
  assert.deepEqual(typed.response_format.json_schema.schema.properties.category.enum, ['c1', 'c2', 'none'])
})

test('no excluye modelos por parámetros que no admiten y deja margen al razonamiento', () => {
  // claude-haiku-5.5 no admite temperature: con require_parameters no quedaría ningún proveedor.
  const typed = buildRequest(input, 'a/b') as unknown as RequestShape
  assert.equal(typed.temperature, undefined)
  assert.equal(typed.provider, undefined)
  assert.equal(typed.reasoning.effort, 'low')
  assert.ok(typed.max_tokens >= 4000)
})

test('sin categorías solo se puede responder none', () => {
  const typed = buildRequest({ ...input, categories: [] }, 'a/b') as unknown as RequestShape
  assert.deepEqual(typed.response_format.json_schema.schema.properties.category.enum, ['none'])
})

test('un ciclo de categorías no bloquea', () => {
  const loop = [{ id: 'a', name: 'A', order: 1, padreId: 'b' }, { id: 'b', name: 'B', order: 2, padreId: 'a' }]
  assert.ok(buildRequest({ ...input, categories: loop }, 'a/b'))
})

test('traduce la referencia a la categoría real', async () => {
  assert.deepEqual(await inferBookmark(input, config, answer(good)), {
    name: 'X', subtitle: 'Una red', categoryId: 'uuid-mac', iconQuery: 'x'
  })
})

test('none o una referencia inventada dejan la categoría vacía', async () => {
  for (const category of ['none', 'c99', 7]) {
    assert.equal((await inferBookmark(input, config, answer({ ...good, category }))).categoryId, null)
  }
})

test('recorta los textos y quita saltos de línea', async () => {
  const result = await inferBookmark(input, config, answer({ ...good, name: 'n'.repeat(300), subtitle: `a\nb${'c'.repeat(300)}` }))
  assert.equal(result.name.length, 120)
  assert.equal(result.subtitle.length, 200)
  assert.ok(result.subtitle.startsWith('a b'))
})

test('distingue los errores de OpenRouter sin filtrar la clave', async () => {
  const cases: Array<[number, string]> = [[401, 'AI_KEY_REJECTED'], [403, 'AI_KEY_REJECTED'], [402, 'AI_NO_CREDIT'], [429, 'AI_RATE_LIMITED'], [400, 'AI_MODEL_UNAVAILABLE'], [404, 'AI_MODEL_UNAVAILABLE'], [500, 'AI_FAILED']]
  for (const [status, code] of cases) {
    await assert.rejects(inferBookmark(input, config, respond(status, { error: { message: 'sk-or-secreta' } })), (err: { code: string; message: string }) => {
      assert.equal(err.code, code)
      assert.ok(!err.message.includes('sk-or-secreta'))
      return true
    })
  }
})

test('red caída o respuesta no válida es AI_FAILED', async () => {
  const down = (async () => { throw new Error('sk-or-secreta') }) as typeof fetch
  for (const impl of [down, respond(200, 'no json'), respond(200, { choices: [] }), respond(200, { choices: [{ message: { content: '[' } }] }), answer(null)]) {
    await assert.rejects(inferBookmark(input, config, impl), { code: 'AI_FAILED' })
  }
})
