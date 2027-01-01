import type { Category } from '../types/index.js'
import { findIcon, type EnrichIcon } from './icon.js'
import { AiError, inferBookmark, type AiResult } from './openrouter.js'
import { fallbackName, normalizeClientPage, parsePage, type PageData } from './pageMetadata.js'
import { safeFetch, type Fetcher } from './safeFetch.js'

export interface EnrichWarning {
  code: string
  message: string
}

export interface EnrichResult {
  name: string
  subtitle: string
  categoryId: string | null
  icon: EnrichIcon | null
  warnings: EnrichWarning[]
}

export interface EnrichDeps {
  fetcher: Fetcher
  infer: typeof inferBookmark
  findIcon: typeof findIcon
}

const PAGE_MAX_BYTES = 5 * 1024 * 1024
const ICON_TIMEOUT_MS = 15_000
const EMPTY_PAGE: PageData = { title: '', description: '', siteName: '', icons: [] }
const defaultDeps: EnrichDeps = { fetcher: safeFetch, infer: inferBookmark, findIcon }

/** El icono es opcional: si tarda demasiado, se responde sin él. */
const withDeadline = <T>(work: Promise<T>, ms: number): Promise<T | null> => {
  let timer: NodeJS.Timeout
  const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), ms) })
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer))
}

/** Cada paso puede fallar por separado: siempre se devuelve algo que se pueda guardar. */
export const enrichBookmark = async (
  input: { url: string; page?: unknown },
  ctx: { categories: Category[]; config: { apiKey: string; model: string } },
  deps: EnrichDeps = defaultDeps
): Promise<EnrichResult> => {
  const warnings: EnrichWarning[] = []

  let page = normalizeClientPage(input.page, input.url)
  if (!page) {
    try {
      page = parsePage(await deps.fetcher(input.url, { maxBytes: PAGE_MAX_BYTES, accept: 'text/html,application/xhtml+xml' }))
    } catch {
      page = EMPTY_PAGE
      warnings.push({ code: 'PAGE_UNREACHABLE', message: 'No se ha podido leer la página' })
    }
  }

  let ai: AiResult | null = null
  try {
    ai = await deps.infer({ url: input.url, page, categories: ctx.categories }, ctx.config)
  } catch (err) {
    const { code, message } = err instanceof AiError ? err : new AiError('AI_FAILED')
    warnings.push({ code, message })
  }

  const name = ai?.name || page.title || fallbackName(input.url)
  const iconNames = [ai?.iconQuery ?? '', name, page.siteName].filter(Boolean)
  const icon = await withDeadline(deps.findIcon(iconNames, page.icons, deps.fetcher), ICON_TIMEOUT_MS).catch(() => null)

  return {
    name,
    subtitle: ai?.subtitle || page.description.slice(0, 200),
    categoryId: ai?.categoryId ?? null,
    icon,
    warnings
  }
}
