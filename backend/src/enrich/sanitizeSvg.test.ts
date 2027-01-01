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

test('acepta reglas CSS sencillas y descarta las peligrosas', () => {
  assert.ok(run('<style>.cls-1,#b{fill:#f00}path{stroke:red}</style>').includes('.cls-1'))
  for (const css of ['@import "x";', '.a{fill:url(https://e.com)}', '.a{fill:\\75rl(x)}', 'body{display:none}', '*{display:none}', '.a{}&lt;/style&gt;&lt;img src=x onerror=y&gt;']) {
    assert.ok(!run(`<style>${css}</style>`).includes('<style'), css)
  }
  assert.ok(run('<path style="fill:#f00" d="M0 0"/>').includes('style="fill:#f00"'))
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
