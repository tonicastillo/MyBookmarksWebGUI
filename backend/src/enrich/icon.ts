import type { IconCandidate } from './pageMetadata.js'
import type { Fetcher } from './safeFetch.js'
import { sanitizeSvg } from './sanitizeSvg.js'

export interface EnrichIcon {
  dataUrl: string
  mime: string
  source: 'dashboardicons' | 'site-svg' | 'site-image'
}

type Catalog = Record<string, { base: string; aliases: string[] }>

const CATALOG_URL = 'https://raw.githubusercontent.com/homarr-labs/dashboard-icons/main/metadata.json'
const ICON_BASE_URL = 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg'
const CATALOG_TTL_MS = 24 * 60 * 60 * 1000
const MAX_ICON_BYTES = 1024 * 1024
const MAX_ATTEMPTS = 5

const normalize = (value: string): string =>
  value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')

/** Solo coincidencia exacta de nombre o alias: un logo parecido sería un logo equivocado. */
export const matchDashboardIcon = (names: string[], catalog: Catalog): string | null => {
  const entries = Object.entries(catalog).filter(([, icon]) => icon.base === 'svg')
  for (const name of names) {
    const wanted = normalize(name)
    if (!wanted) continue
    const match = entries.find(([slug]) => normalize(slug) === wanted)
      ?? entries.find(([, icon]) => (icon.aliases ?? []).some((alias) => normalize(alias) === wanted))
    if (match) return match[0]
  }
  return null
}

const catalogs = new WeakMap<Fetcher, { expires: number; catalog: Catalog }>()

const loadCatalog = async (fetcher: Fetcher): Promise<Catalog> => {
  const cached = catalogs.get(fetcher)
  if (cached && cached.expires > Date.now()) return cached.catalog
  const { body } = await fetcher(CATALOG_URL, { maxBytes: 5 * 1024 * 1024 })
  const catalog = JSON.parse(body.toString('utf8')) as Catalog
  catalogs.set(fetcher, { expires: Date.now() + CATALOG_TTL_MS, catalog })
  return catalog
}

/** El tipo se deduce de los bytes: muchas webs sirven HTML o un tipo equivocado. */
const rasterMime = (body: Buffer): string | null => {
  const ascii = body.subarray(0, 16).toString('latin1')
  if (ascii.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (ascii.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (ascii.startsWith('GIF8')) return 'image/gif'
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp'
  if (ascii.slice(4, 12) === 'ftypavif') return 'image/avif'
  return null
}

const toIcon = (body: Buffer, mime: string, source: EnrichIcon['source']): EnrichIcon => ({
  dataUrl: `data:${mime};base64,${body.toString('base64')}`,
  mime,
  source
})

const readSvg = (body: Buffer, source: EnrichIcon['source']): EnrichIcon | null => {
  const svg = sanitizeSvg(body.toString('utf8'))
  return svg ? toIcon(Buffer.from(svg), 'image/svg+xml', source) : null
}

const readDataUrl = (href: string): Buffer => {
  const comma = href.indexOf(',')
  const payload = href.slice(comma + 1)
  return /;base64$/i.test(href.slice(0, comma))
    ? Buffer.from(decodeURIComponent(payload), 'base64')
    : Buffer.from(decodeURIComponent(payload))
}

const isSvg = ({ href, type }: IconCandidate): boolean =>
  type?.toLowerCase() === 'image/svg+xml' || /^data:image\/svg/i.test(href) || /\.svg$/i.test(href.split(/[?#]/)[0])

const sizeOf = ({ sizes, rel }: IconCandidate): number => {
  const declared = (sizes ?? '').match(/\d+(?=x\d+)/gi)?.map(Number) ?? []
  if (declared.length > 0) return Math.max(...declared)
  return rel.includes('apple-touch-icon') ? 180 : 0
}

const fromDashboard = async (names: string[], fetcher: Fetcher): Promise<EnrichIcon | null> => {
  const slug = matchDashboardIcon(names, await loadCatalog(fetcher))
  if (!slug) return null
  const { body } = await fetcher(`${ICON_BASE_URL}/${encodeURIComponent(slug)}.svg`, { maxBytes: MAX_ICON_BYTES })
  return readSvg(body, 'dashboardicons')
}

const fromSite = async (candidate: IconCandidate, fetcher: Fetcher): Promise<EnrichIcon | null> => {
  const body = candidate.href.startsWith('data:')
    ? readDataUrl(candidate.href)
    : (await fetcher(candidate.href, { maxBytes: MAX_ICON_BYTES, timeoutMs: 5000, accept: 'image/*' })).body
  if (body.length > MAX_ICON_BYTES) return null
  const mime = rasterMime(body)
  return mime ? toIcon(body, mime, 'site-image') : readSvg(body, 'site-svg')
}

const orNull = async (attempt: Promise<EnrichIcon | null>): Promise<EnrichIcon | null> => {
  try {
    return await attempt
  } catch {
    return null
  }
}

/** dashboardicons → SVG de la web → imagen más grande de la web. */
export const findIcon = async (
  names: string[],
  candidates: IconCandidate[],
  fetcher: Fetcher
): Promise<EnrichIcon | null> => {
  const dashboard = await orNull(fromDashboard(names, fetcher))
  if (dashboard) return dashboard
  const ordered = [...candidates].sort((a, b) => Number(isSvg(b)) - Number(isSvg(a)) || sizeOf(b) - sizeOf(a))
  for (const candidate of ordered.slice(0, MAX_ATTEMPTS)) {
    const icon = await orNull(fromSite(candidate, fetcher))
    if (icon) return icon
  }
  return null
}
