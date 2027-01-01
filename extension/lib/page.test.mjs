import assert from 'node:assert/strict'
import { test } from 'node:test'
import { categoryOptions, findDuplicate, normalizeUrl } from './page.js'

test('iguala URLs que solo difieren en mayúsculas del host, barra final o ancla', () => {
  assert.equal(normalizeUrl('https://X.com/a/#z'), 'https://x.com/a')
  assert.equal(normalizeUrl('https://x.com'), normalizeUrl('https://x.com/'))
  assert.equal(normalizeUrl('https://x.com/a/?id=1'), normalizeUrl('https://x.com/a?id=1'))
})

test('distingue parámetros y rutas dentro del fragmento', () => {
  assert.notEqual(normalizeUrl('https://x.com/a?id=1'), normalizeUrl('https://x.com/a?id=2'))
  assert.notEqual(normalizeUrl('https://x.com/#/uno'), normalizeUrl('https://x.com/#/dos'))
})

test('encuentra duplicados por url y por alternateUrls', () => {
  const list = [
    { id: '0', url: '' }, { id: '1', url: 'no válida' }, { id: '2', url: 'https://x.com/a' },
    { id: '3', url: 'https://y.com', alternateUrls: [{ title: '', url: 'http://10.0.0.2/' }] }
  ]
  assert.equal(findDuplicate(list, 'https://x.com/a/#b')?.id, '2')
  assert.equal(findDuplicate(list, 'http://10.0.0.2')?.id, '3')
  assert.equal(findDuplicate(list, 'https://z.com'), null)
})

test('ordena las categorías en árbol, sin perder huérfanas ni ciclos', () => {
  const options = categoryOptions([
    { id: 'b', name: 'B', order: 2 }, { id: 'a1', name: 'A1', order: 9, padreId: 'a' }, { id: 'a', name: 'A', order: 1 },
    { id: 'h', name: 'H', order: 3, padreId: 'borrada' }, { id: 'c1', name: 'C1', order: 4, padreId: 'c2' }, { id: 'c2', name: 'C2', order: 5, padreId: 'c1' }
  ])
  assert.deepEqual(options.map((o) => `${o.depth}${o.name}`), ['0A', '1A1', '0B', '0H', '0C1', '1C2'])
})
