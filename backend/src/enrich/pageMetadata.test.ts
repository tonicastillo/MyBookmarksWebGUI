import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fallbackName, normalizeClientPage, parsePage } from './pageMetadata.js'

const html = (body: string | Buffer, extra = {}) => ({
  finalUrl: 'https://x.com/dir/page', mime: 'text/html', body: Buffer.from(body as string), ...extra
})

test('Open Graph gana a title y meta description, con entidades decodificadas', () => {
  const page = parsePage(html(`<title>Otro</title><meta name="description" content="otra">
    <meta property="og:title" content="Tom &amp; Jerry"><meta property="og:description" content="Uno &quot;dos&quot;">
    <meta property="og:site_name" content="X">`))
  assert.equal(page.title, 'Tom & Jerry')
  assert.equal(page.description, 'Uno "dos"')
  assert.equal(page.siteName, 'X')
})

test('sin Open Graph usa title y meta description', () => {
  const page = parsePage(html('<title>\n A  &amp; B </title><META NAME="Description" content="d">'))
  assert.equal(page.title, 'A & B')
  assert.equal(page.description, 'd')
})

test('resuelve los iconos y añade favicon.ico al final', () => {
  const page = parsePage(html('<link rel="shortcut icon" href="a.svg" type="image/svg+xml"><link rel="apple-touch-icon" sizes="180x180" href="/t.png"><link rel="stylesheet" href="s.css">'))
  assert.deepEqual(page.icons.map((i) => i.href), ['https://x.com/dir/a.svg', 'https://x.com/t.png', 'https://x.com/favicon.ico'])
  assert.equal(page.icons[1].sizes, '180x180')
})

test('respeta base href', () => {
  const page = parsePage(html('<base href="https://cdn.com/z/"><link rel="icon" href="a.png">'))
  assert.equal(page.icons[0].href, 'https://cdn.com/z/a.png')
})

test('lee tildes en latin1 según la cabecera o el meta', () => {
  assert.equal(parsePage(html(Buffer.from('<title>Cámara</title>', 'latin1'), { charset: 'iso-8859-1' })).title, 'Cámara')
  assert.equal(parsePage(html(Buffer.from('<meta charset="iso-8859-1"><title>Cámara</title>', 'latin1'))).title, 'Cámara')
})

test('un charset desconocido no rompe la lectura', () => {
  assert.equal(parsePage(html('<title>Hola</title>', { charset: 'inventado' })).title, 'Hola')
})

test('lo que no es HTML queda sin título ni iconos', () => {
  assert.deepEqual(parsePage(html('%PDF', { mime: 'application/pdf' })), { title: '', description: '', siteName: '', icons: [] })
})

test('el nombre de reserva es el dominio', () => {
  assert.equal(fallbackName('https://www.excalidraw.com/a?b'), 'excalidraw.com')
})

test('los datos de la extensión se recortan y filtran', () => {
  const page = normalizeClientPage({
    title: 'a'.repeat(400), description: 'b'.repeat(2000), siteName: 5,
    icons: [{ href: 'javascript:alert(1)' }, { href: 'data:image/png;base64,AA' }, { href: 'data:text/html,x' }, null, { href: '/i.png', rel: 'icon' },
      ...Array.from({ length: 40 }, (_, i) => ({ href: `https://x.com/${i}.png` }))]
  }, 'https://x.com/dir/')
  assert.ok(page)
  assert.equal(page.title.length, 300)
  assert.equal(page.description.length, 1000)
  assert.equal(page.siteName, '')
  assert.equal(page.icons.length, 20)
  assert.deepEqual(page.icons.slice(0, 2).map((i) => i.href), ['data:image/png;base64,AA', 'https://x.com/i.png'])
})

test('unos datos de la extensión que no son un objeto se ignoran', () => {
  for (const raw of [undefined, null, 'x', []]) assert.equal(normalizeClientPage(raw, 'https://x.com'), null)
})
