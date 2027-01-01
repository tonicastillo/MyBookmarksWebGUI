import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { beforeEach, test } from 'node:test'
import { decryptSecret, encryptSecret } from './secrets.js'

const newSecret = () => randomBytes(32).toString('base64')

beforeEach(() => {
  process.env.CREDENTIALS_SECRET = newSecret()
})

test('descifra lo que cifra', () => {
  assert.equal(decryptSecret(encryptSecret('sk-or-ñ')), 'sk-or-ñ')
})

test('cifrar dos veces lo mismo da resultados distintos', () => {
  assert.notEqual(encryptSecret('a'), encryptSecret('a'))
})

test('un cifrado alterado no se descifra', () => {
  const raw = Buffer.from(encryptSecret('hola').slice(3), 'base64')
  raw[raw.length - 1] ^= 1
  assert.throws(() => decryptSecret(`v1:${raw.toString('base64')}`), { code: 'DECRYPT_FAILED' })
})

test('otra clave maestra no descifra', () => {
  const stored = encryptSecret('hola')
  process.env.CREDENTIALS_SECRET = newSecret()
  assert.throws(() => decryptSecret(stored), { code: 'DECRYPT_FAILED' })
})

test('un valor sin formato no se descifra', () => {
  assert.throws(() => decryptSecret('hola'), { code: 'DECRYPT_FAILED' })
})

test('sin clave maestra indica que falta', () => {
  delete process.env.CREDENTIALS_SECRET
  assert.throws(() => encryptSecret('a'), { code: 'SECRET_MISSING' })
})

test('una clave maestra corta no es válida', () => {
  process.env.CREDENTIALS_SECRET = randomBytes(16).toString('base64')
  assert.throws(() => encryptSecret('a'), { code: 'SECRET_INVALID' })
})
