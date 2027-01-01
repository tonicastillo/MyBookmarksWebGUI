import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { getOpenRouterConfig, toPublic, toStored } from './openrouterCredential.js'

process.env.CREDENTIALS_SECRET = randomBytes(32).toString('base64')

test('guarda la clave cifrada y el modelo inicial', () => {
  const stored = toStored({ apiKey: ' sk-or-v1-abcd1234 ' })
  assert.equal(stored.model, 'anthropic/claude-haiku-5.5')
  assert.ok(!JSON.stringify(stored).includes('abcd1234'))
  assert.equal(getOpenRouterConfig({ ...stored }).apiKey, 'sk-or-v1-abcd1234')
})

test('la versión pública solo enseña los 4 últimos caracteres', () => {
  const stored = toStored({ apiKey: 'sk-or-v1-abcd1234' })
  assert.deepEqual(toPublic(stored), { hasKey: true, apiKeyLast4: '1234', model: stored.model })
})

test('editar con la clave vacía conserva la anterior', () => {
  const stored = toStored({ apiKey: 'sk-or-v1-abcd1234' })
  const edited = toStored({ apiKey: '', model: 'x/y' }, stored)
  assert.equal(edited.apiKeyEnc, stored.apiKeyEnc)
  assert.equal(edited.apiKeyLast4, '1234')
  assert.equal(edited.model, 'x/y')
})

test('crear sin clave falla', () => {
  assert.throws(() => toStored({ apiKey: '' }), /clave/i)
})
