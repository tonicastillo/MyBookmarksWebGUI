import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sanitizeSvg } from './sanitizeSvg.js'

const wrap = (inner: string, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"${attrs}>${inner}</svg>`
const run = (inner: string, attrs = '') => sanitizeSvg(wrap(inner, attrs)) ?? 'NULL'

test('conserva el dibujo', () => {
  const out = run('<defs><linearGradient id="a"><stop offset="0" stop-color="#fff"/></linearGradient></defs><g fill="url(#a)"><path d="M0 0h1"/><use xlink:href="#a"/><use href="#b"/></g>')
  for (const part of ['viewBox="0 0 10 10"', '<linearGradient id="a">', 'fill="url(#a)"', 'd="M0 0h1"', 'xlink:href="#a"', ' href="#b"', 'xmlns="http://www.w3.org/2000/svg"']) assert.ok(out.includes(part), part)
})

test('elimina código y referencias externas', () => {
  const out = run(`<script>alert(1)</script><foreignObject><b>x</b></foreignObject><!-- c --><animate attributeName="href" to="javascript:x"/>
    <path onload="x()" d="M1 1"/><use href="https://evil.com/a.svg#x"/><use xlink:href="javascript:x"/><image href="https://evil.com/p.png"/>
    <rect fill="url(https://evil.com/x)" style="background:url(//evil.com)"/><h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(2)</h:script>`, ' onload="x()"')
  for (const bad of ['script', 'foreignObject', 'onload', 'evil', 'javascript', 'alert', '<!--', 'animate']) assert.ok(!out.includes(bad), bad)
  assert.ok(out.includes('M1 1'))
})

test('quita DOCTYPE y entidades propias', () => {
  const out = sanitizeSvg(`<?xml version="1.0"?><!DOCTYPE svg PUBLIC "a" "b">${wrap('<path d="M1 1"/>')}`) ?? ''
  assert.ok(out.startsWith('<svg'))
})

test('aplica el CSS a cada elemento y no deja hojas de estilo ni clases', () => {
  const out = run('<style>/* x */ path{stroke:red;fill:blue} .cls-1, #b{fill:#f00}</style><path class="cls-1" d="M1 1"/><path id="b" d="M2 2"/><g/>')
  assert.ok(!out.includes('<style') && !out.includes('class='))
  assert.match(out, /<path style="stroke:red;fill:#f00" d="M1 1">/)
  assert.match(out, /<path style="stroke:red;fill:#f00" id="b" d="M2 2">/)
  assert.ok(out.includes('<g></g>'))
})

test('el estilo del elemento gana a la hoja, y esta a los atributos', () => {
  const out = run('<style>.a{fill:#111;opacity:.5}</style><path class="a" fill="#333" style="fill:#222"/>')
  assert.ok(out.includes('style="fill:#222;opacity:.5"'))
})

test('ignora las reglas que no entiende y conserva el resto', () => {
  const out = run('<style>@import "x";@media (prefers-color-scheme:dark){path{fill:#fff}}g path{fill:#eee}.a{fill:#f00}</style><path class="a"/>')
  assert.ok(out.includes('style="fill:#f00"') && !out.includes('#fff') && !out.includes('#eee'))
})

test('descarta CSS que carga recursos o altera la página', () => {
  for (const css of [
    'fill:image-set("https://e.com" 1x)', 'fill:url(https://e.com)', 'fill:\\75rl(x)', 'position:fixed', 'width:100vw',
    'background:red', 'z-index:9', 'fill:var(--x)', 'fill:url(#a) url(//e.com)', 'filter:url("//e.com#a")'
  ]) {
    assert.ok(!run(`<path style='${css}'/>`).includes('style='), css)
    assert.ok(!run(`<style>path{${css}}</style><path/>`).includes('style='), css)
  }
  assert.ok(!run('<rect fill="image-set(&quot;https://e.com&quot; 1x)"/>').includes('e.com'))
  assert.ok(run('<g transform="translate(1 2) rotate(3)" fill="rgb(1,2,3)"/>').includes('translate(1 2) rotate(3)'))
})

test('un SVG hostil no bloquea el servidor', () => {
  const started = Date.now()
  run(`<style>${'/*a'.repeat(100_000)}</style>`)
  run(`<style>${'a{'.repeat(200_000)}</style>`)
  run(`<style>${'.a{fill:red}'.repeat(40_000)}</style>${'<path class="a"/>'.repeat(20)}`)
  run(`<path style="${'url('.repeat(100_000)}"/>`)
  run(`<style>g{${'fill:red;'.repeat(5000)}}</style>${'<g/>'.repeat(50_000)}`)
  assert.ok(Date.now() - started < 1500, `${Date.now() - started} ms`)
})

test('una imagen incrustada solo puede ser ráster', () => {
  assert.ok(run('<image href="data:image/png;base64,AAAA"/>').includes('data:image/png'))
  assert.ok(!run('<image href="data:image/svg+xml;base64,AAAA"/>').includes('data:'))
})

test('escapa los textos', () => {
  const out = run('<text>&lt;img src=x onerror=y&gt;</text><path id="&quot;&gt;&lt;script&gt;"/>')
  assert.ok(!out.includes('<img') && !out.includes('<script'))
})

test('acepta un SVG sin xmlns y se lo añade', () => {
  assert.ok(sanitizeSvg('<svg viewBox="0 0 1 1"><path d="M0 0"/></svg>')?.includes('xmlns="http://www.w3.org/2000/svg"'))
})

test('devuelve null si no es un SVG válido', () => {
  for (const bad of ['<html><svg/></html>', '<svg><path></svg>', 'hola', '', `${'<svg>'.repeat(20000)}`, '<svg xmlns="http://www.w3.org/1999/xhtml"><path/></svg>']) assert.equal(sanitizeSvg(bad), null, bad.slice(0, 40))
})
