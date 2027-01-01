// Página de la pestaña activa y comparación con los bookmarks guardados.

const isHttp = (url) => /^https?:\/\//i.test(url ?? '')

/**
 * Forma comparable de una URL: sin ancla ni barra final. El fragmento se conserva
 * cuando es una ruta (`#/…`, `#!…`), porque ahí identifica páginas distintas.
 */
export const normalizeUrl = (raw) => {
  const url = new URL(raw)
  const route = /^#[/!]/.test(url.hash) ? url.hash : ''
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}${route}`
}

const safeNormalize = (raw) => {
  try {
    return normalizeUrl(raw)
  } catch {
    return null
  }
}

export const findDuplicate = (bookmarks, url) => {
  const wanted = safeNormalize(url)
  if (!wanted) return null
  return bookmarks.find((b) =>
    [b.url, ...(b.alternateUrls ?? []).map((a) => a.url)].some((u) => u && safeNormalize(u) === wanted)
  ) ?? null
}

/** Categorías en orden de árbol: `[{ id, name, depth }]`. */
export const categoryOptions = (categories) => {
  const sorted = [...categories].sort((a, b) => a.order - b.order)
  const ids = new Set(sorted.map((c) => c.id))
  const added = new Set()
  const options = []
  const add = (category, depth) => {
    if (added.has(category.id)) return
    added.add(category.id)
    options.push({ id: category.id, name: category.name, depth })
    sorted.filter((c) => c.padreId === category.id).forEach((child) => add(child, depth + 1))
  }
  sorted.filter((c) => !ids.has(c.padreId)).forEach((root) => add(root, 0))
  sorted.forEach((c) => add(c, 0)) // restos: ciclos
  return options
}

/** Se ejecuta dentro de la página: no puede usar nada de fuera de la función. */
const extractPage = () => {
  const meta = (key) =>
    document.querySelector(`meta[property="${key}" i], meta[name="${key}" i]`)?.getAttribute('content') ?? ''
  const icons = [...document.querySelectorAll('link[rel~="icon" i], link[rel~="apple-touch-icon" i], link[rel~="apple-touch-icon-precomposed" i]')]
    .filter((link) => link.href && link.href.length < 500_000)
    .slice(0, 19)
    .map((link) => ({
      href: link.href,
      rel: link.rel.toLowerCase(),
      type: link.getAttribute('type') ?? '',
      sizes: link.getAttribute('sizes') ?? ''
    }))
  return {
    // document.title va primero: en las SPA, Open Graph suele quedarse en la primera página.
    title: document.title || meta('og:title'),
    description: meta('og:description') || meta('description'),
    siteName: meta('og:site_name'),
    icons: [...icons, { href: new URL('/favicon.ico', location.origin).href, rel: 'icon', type: '', sizes: '' }]
  }
}

/** URL de la pestaña activa si se puede guardar, o null. */
export const getActiveTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  return tab && isHttp(tab.url) ? tab : null
}

/** `{ url, page }` de la pestaña activa, o null si no es http/https. */
export const readActivePage = async () => {
  const tab = await getActiveTab()
  if (!tab) return null
  const basic = { title: tab.title ?? '', description: '', siteName: '', icons: [] }
  try {
    const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: extractPage })
    return { url: tab.url, page: injection?.result ?? basic }
  } catch {
    // Páginas donde el navegador no permite extensiones (tienda, visor de PDF…).
    return { url: tab.url, page: basic }
  }
}
