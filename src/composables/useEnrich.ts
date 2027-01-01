import { ref } from 'vue'
import { enrichBookmarkApi, type ApiError } from '@/api/client'
import type { EnrichResult } from '@/types'

const KEY_ERRORS = new Set<unknown>(['OPENROUTER_KEY_MISSING', 'OPENROUTER_KEY_UNREADABLE'])

/** Pide los datos de una URL. Solo cuenta la última petición. */
export const useEnrich = () => {
  const loading = ref(false)
  const messages = ref<string[]>([])
  const needsKey = ref(false)
  let lastRequest = 0

  /** `isCurrent` se consulta al llegar la respuesta, para descartar la de una URL anterior. */
  const run = async (url: string, isCurrent: () => boolean): Promise<EnrichResult | null> => {
    const request = ++lastRequest
    loading.value = true
    messages.value = []
    needsKey.value = false
    try {
      const result = await enrichBookmarkApi(url)
      if (request !== lastRequest || !isCurrent()) return null
      messages.value = result.warnings.map((w) => w.message)
      return result
    } catch (e) {
      if (request !== lastRequest || !isCurrent()) return null
      const error = e as ApiError
      needsKey.value = KEY_ERRORS.has(error.details?.code)
      messages.value = [error.message || 'No se han podido obtener los datos']
      return null
    } finally {
      if (request === lastRequest) loading.value = false
    }
  }

  return { loading, messages, needsKey, run }
}
