import { parse } from 'node-html-parser'
import type { FetchedResource } from './safeFetch.js'

export interface IconCandidate {
  href: string
  rel: string
  type?: string
  sizes?: string
}

export interface PageData {
  title: string
  description: string
  siteName: string
  icons: IconCandidate[]
}

const MAX_TITLE = 300
const MAX_DESCRIPTION = 1000
const MAX_ICONS = 20

const clean = (value: unknown, max: number): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

const resolveIcon = (href: unknown, base: string): string | null => {
  if (typeof href !== 'string' || !href.trim()) return null
  try {
    const url = new URL(href.trim(), base)
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.href
    return /^data:image\//i.test(url.href) ? url.href : null
  } catch {
    return null
  }
}

const decode = (body: Buffer, charset?: string): string => {
  const declared = charset ?? body.subarray(0, 2048).toString('latin1').match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1]
  try {
    return new TextDecoder(declared ?? 'utf-8').decode(body)
  } catch {
    return new TextDecoder().decode(body)
  }
}

export const parsePage = (resource: FetchedResource): PageData => {
  const isHtml = !resource.mime || resource.mime === 'text/html' || resource.mime === 'application/xhtml+xml'
  if (!isHtml) return { title: '', description: '', siteName: '', icons: [] }

  const root = parse(decode(resource.body, resource.charset))
  const metas = new Map<string, string>()
  for (const node of root.querySelectorAll('meta')) {
    const key = (node.getAttribute('property') ?? node.getAttribute('name') ?? '').toLowerCase()
    const content = node.getAttribute('content')
    if (key && content && !metas.has(key)) metas.set(key, content)
  }

  const baseHref = root.querySelector('base')?.getAttribute('href')
  let base = resource.finalUrl
  try {
    if (baseHref) base = new URL(baseHref, resource.finalUrl).href
  } catch {
    // base no válida: se usa la URL de la página
  }

  const icons: IconCandidate[] = []
  for (const node of root.querySelectorAll('link')) {
    const rel = (node.getAttribute('rel') ?? '').toLowerCase()
    if (!/(^|\s)(icon|apple-touch-icon(-precomposed)?)(\s|$)/.test(rel)) continue
    const href = resolveIcon(node.getAttribute('href'), base)
    if (href) icons.push({ href, rel, type: node.getAttribute('type'), sizes: node.getAttribute('sizes') })
  }

  return {
    title: clean(metas.get('og:title') || root.querySelector('title')?.text, MAX_TITLE),
    description: clean(metas.get('og:description') || metas.get('description'), MAX_DESCRIPTION),
    siteName: clean(metas.get('og:site_name'), MAX_TITLE),
    icons: [...icons.slice(0, MAX_ICONS - 1), { href: new URL('/favicon.ico', resource.finalUrl).href, rel: 'icon' }]
  }
}

/** Datos leídos por la extensión: vienen del cliente, así que se validan y recortan. */
export const normalizeClientPage = (raw: unknown, baseUrl: string): PageData | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const input = raw as Record<string, unknown>
  const icons: IconCandidate[] = []
  for (const item of Array.isArray(input.icons) ? input.icons : []) {
    if (icons.length === MAX_ICONS) break
    if (!item || typeof item !== 'object') continue
    const icon = item as Record<string, unknown>
    const href = resolveIcon(icon.href, baseUrl)
    if (!href) continue
    icons.push({ href, rel: clean(icon.rel, 60), type: clean(icon.type, 60) || undefined, sizes: clean(icon.sizes, 60) || undefined })
  }
  return {
    title: clean(input.title, MAX_TITLE),
    description: clean(input.description, MAX_DESCRIPTION),
    siteName: clean(input.siteName, MAX_TITLE),
    icons
  }
}

export const fallbackName = (url: string): string => new URL(url).hostname.replace(/^www\./, '')
