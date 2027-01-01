import { decryptSecret, encryptSecret } from './secrets.js'

export const OPENROUTER_TYPE = 'openrouter'
export const DEFAULT_OPENROUTER_MODEL = 'anthropic/claude-haiku-5.5'

export interface StoredOpenRouter {
  apiKeyEnc: string
  apiKeyLast4: string
  model: string
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** Entrada del formulario → lo que se guarda. Una clave vacía conserva la anterior. */
export const toStored = (input: Record<string, unknown>, previous?: StoredOpenRouter): StoredOpenRouter => {
  const apiKey = text(input.apiKey)
  const model = text(input.model) || DEFAULT_OPENROUTER_MODEL
  if (apiKey) return { apiKeyEnc: encryptSecret(apiKey), apiKeyLast4: apiKey.slice(-4), model }
  if (!previous?.apiKeyEnc) throw new Error('La clave de OpenRouter es obligatoria')
  return { apiKeyEnc: previous.apiKeyEnc, apiKeyLast4: previous.apiKeyLast4, model }
}

/** Lo único que sale hacia el navegador: nunca la clave, ni siquiera cifrada. */
export const toPublic = (stored: StoredOpenRouter): { hasKey: true; apiKeyLast4: string; model: string } => ({
  hasKey: true,
  apiKeyLast4: stored.apiKeyLast4,
  model: stored.model
})

export const getOpenRouterConfig = (data: Record<string, unknown>): { apiKey: string; model: string } => ({
  apiKey: decryptSecret(text(data.apiKeyEnc)),
  model: text(data.model) || DEFAULT_OPENROUTER_MODEL
})
