import assert from 'node:assert/strict'
import { test } from 'node:test'
import { findIcon, matchDashboardIcon } from './icon.js'
import type { Fetcher } from './safeFetch.js'

const entry = (aliases: string[] = [], base = 'svg') => ({ base, aliases })
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0"/></svg>'
const PNG = Buffer.from('89504e470d0a1a0a0000', 'hex')
const ICO = Buffer.from('000001000100', 'hex')

/** Responde según el final de la URL; lo que no esté en la tabla falla. */
const fetcherWith = (table: Record<string, string | Buffer>) => {
  const calls: string[] = []
  const fetcher: Fetcher = async (url) => {
    calls.push(url)
    const key = Object.keys(table).find((k) => url.endsWith(k))
    if (!key) throw new Error('404')
    return { finalUrl: url, mime: 'application/octet-stream', body: Buffer.from(table[key] as string) }
  }
  return { fetcher, calls }
}
const catalog = JSON.stringify({ github: entry(), 'home-assistant': entry(['HASS']) })

test('empareja ignorando mayúsculas, tildes y separadores', () => {
  const list = { 'home-assistant': entry(), pokemon: entry() }
  assert.equal(matchDashboardIcon(['Home Assistant'], list), 'home-assistant')
  assert.equal(matchDashboardIcon(['HomeAssistant'], list), 'home-assistant')
  assert.equal(matchDashboardIcon(['Pokémon'], list), 'pokemon')
})

test('empareja por alias pero no por parecido ni sin SVG', () => {
  assert.equal(matchDashboardIcon(['hass'], { 'home-assistant': entry(['HASS']) }), 'home-assistant')
  assert.equal(matchDashboardIcon(['Git'], { github: entry() }), null)
  assert.equal(matchDashboardIcon(['x'], { x: entry([], 'png') }), null)
  assert.equal(matchDashboardIcon(['', '日本'], { x: entry(['中国']) }), null)
})

test('prefiere dashboardicons', async () => {
  const { fetcher } = fetcherWith({ 'metadata.json': catalog, '/svg/github.svg': SVG, '/a.svg': SVG })
  const icon = await findIcon(['GitHub'], [{ href: 'https://x.com/a.svg', rel: 'icon' }], fetcher)
  assert.equal(icon?.source, 'dashboardicons')
  assert.equal(icon?.mime, 'image/svg+xml')
  assert.ok(icon?.dataUrl.startsWith('data:image/svg+xml;base64,'))
})

test('después el SVG de la web, aunque haya un PNG mayor', async () => {
  const { fetcher } = fetcherWith({ 'metadata.json': catalog, '/a.svg': SVG, '/b.png': PNG })
  const icon = await findIcon(['X'], [{ href: 'https://x.com/b.png', rel: 'icon', sizes: '512x512' }, { href: 'https://x.com/a.svg', rel: 'icon' }], fetcher)
  assert.equal(icon?.source, 'site-svg')
})

test('entre imágenes elige la mayor', async () => {
  const { fetcher, calls } = fetcherWith({ 'metadata.json': '{}', '.png': PNG })
  const icon = await findIcon([], [{ href: 'https://x.com/32.png', rel: 'icon', sizes: '32x32' }, { href: 'https://x.com/180.png', rel: 'apple-touch-icon', sizes: '180x180' }], fetcher)
  assert.equal(icon?.source, 'site-image')
  assert.equal(icon?.mime, 'image/png')
  assert.ok(calls.at(-1)?.endsWith('/180.png'))
})

test('un candidato roto pasa al siguiente', async () => {
  const { fetcher } = fetcherWith({ 'metadata.json': '{}', '/html.svg': '<html></html>', '/roto.svg': '<svg><path></svg>', '/favicon.ico': ICO, '/ok.png': PNG })
  const icon = await findIcon([], ['html.svg', 'roto.svg', 'no.svg', 'favicon.ico', 'ok.png'].map((f) => ({ href: `https://x.com/${f}`, rel: 'icon' })), fetcher)
  assert.equal(icon?.mime, 'image/png')
})

test('si falla el catálogo usa los iconos de la web', async () => {
  const { fetcher } = fetcherWith({ '/a.svg': SVG })
  assert.equal((await findIcon(['GitHub'], [{ href: 'https://x.com/a.svg', rel: 'icon' }], fetcher))?.source, 'site-svg')
})

test('si falla todo devuelve null', async () => {
  const { fetcher } = fetcherWith({})
  assert.equal(await findIcon(['GitHub'], [{ href: 'https://x.com/a.svg', rel: 'icon' }], fetcher), null)
})

test('decodifica iconos data: sin descargarlos', async () => {
  const { fetcher, calls } = fetcherWith({ 'metadata.json': '{}' })
  const href = `data:image/svg+xml,${encodeURIComponent(SVG)}`
  assert.equal((await findIcon([], [{ href, rel: 'icon' }], fetcher))?.source, 'site-svg')
  const base64 = `data:image/png;base64,${PNG.toString('base64')}`
  assert.equal((await findIcon([], [{ href: base64, rel: 'icon' }], fetcher))?.source, 'site-image')
  assert.ok(calls.every((url) => url.endsWith('metadata.json')))
})

test('descarga el catálogo una sola vez', async () => {
  const { fetcher, calls } = fetcherWith({ 'metadata.json': catalog, '/svg/github.svg': SVG })
  await findIcon(['GitHub'], [], fetcher)
  await findIcon(['GitHub'], [], fetcher)
  assert.equal(calls.filter((url) => url.endsWith('metadata.json')).length, 1)
})
