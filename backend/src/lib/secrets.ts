import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

export type SecretErrorCode = 'SECRET_MISSING' | 'SECRET_INVALID' | 'DECRYPT_FAILED'

export class SecretError extends Error {
  code: SecretErrorCode

  constructor(code: SecretErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

const PREFIX = 'v1:'
const IV_BYTES = 12
const TAG_BYTES = 16

const masterKey = (): Buffer => {
  const raw = process.env.CREDENTIALS_SECRET?.trim()
  if (!raw) throw new SecretError('SECRET_MISSING', 'El servidor no tiene configurado CREDENTIALS_SECRET')
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32) {
    throw new SecretError('SECRET_INVALID', 'CREDENTIALS_SECRET no es válido: deben ser 32 bytes en base64')
  }
  return key
}

/** Cifra con AES-256-GCM. Formato: `v1:` + base64(iv | tag | cifrado). */
export const encryptSecret = (plain: string): string => {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv)
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64')
}

export const decryptSecret = (stored: string): string => {
  const key = masterKey()
  try {
    if (!stored.startsWith(PREFIX)) throw new Error('formato desconocido')
    const raw = Buffer.from(stored.slice(PREFIX.length), 'base64')
    const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
    decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
    return Buffer.concat([decipher.update(raw.subarray(IV_BYTES + TAG_BYTES)), decipher.final()]).toString('utf8')
  } catch {
    throw new SecretError('DECRYPT_FAILED', 'No se puede descifrar la clave guardada')
  }
}
