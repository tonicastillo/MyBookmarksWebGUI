import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { createFetcher, isBlockedAddress, safeFetch } from './safeFetch.js'

test('bloquea direcciones privadas, locales y reservadas', () => {
  for (const ip of [
    '127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0',
    '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::7f00:1', 'no-es-ip'
  ]) assert.equal(isBlockedAddress(ip), true, ip)
})

test('permite direcciones públicas', () => {
  for (const ip of ['1.1.1.1', '2606:4700::1111', '::ffff:1.1.1.1']) assert.equal(isBlockedAddress(ip), false, ip)
})

test('rechaza protocolos y hosts locales', async () => {
  for (const url of ['file:///etc/passwd', 'http://localhost:1', 'http://127.0.0.1:1', 'http://[::1]:1', 'http://2130706433:1']) {
    await assert.rejects(safeFetch(url), /no permitid/i, url)
  }
})

// Servidor local real; el fetcher de prueba permite 127.0.0.1 pero no otras IP privadas.
const local = createFetcher((ip) => ip !== '127.0.0.1' && isBlockedAddress(ip))
const withServer = async (run: (base: string) => Promise<void>) => {
  const server = createServer((req, res) => {
    const big = Buffer.alloc(50_000, 'a')
    if (req.url === '/gzip') return res.writeHead(200, { 'content-type': 'text/html; charset=UTF-8', 'content-encoding': 'gzip' }).end(gzipSync('Cámara'))
    if (req.url === '/br') return res.writeHead(200, { 'content-encoding': 'br' }).end(brotliCompressSync('Cámara'))
    if (req.url === '/bomb') return res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(big))
    if (req.url === '/big') return res.writeHead(200).end(big)
    if (req.url === '/redirect') return res.writeHead(302, { location: '/gzip' }).end()
    if (req.url === '/evil') return res.writeHead(302, { location: 'http://10.0.0.1/' }).end()
    if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end()
    if (req.url === '/switch') return void req.socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n')
    if (req.url === '/slow') return void res.writeHead(200).write('a')
    res.writeHead(404).end()
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)
  } finally {
    server.closeAllConnections()
    server.close()
  }
}

test('descomprime, sigue redirecciones y lee el tipo', () => withServer(async (base) => {
  const result = await local(`${base}/redirect`)
  assert.equal(result.body.toString(), 'Cámara')
  assert.equal(result.finalUrl, `${base}/gzip`)
  assert.equal(result.mime, 'text/html')
  assert.equal(result.charset, 'utf-8')
  assert.equal((await local(`${base}/br`)).body.toString(), 'Cámara')
}))

test('aplica el límite de tamaño también tras descomprimir', () => withServer(async (base) => {
  await assert.rejects(local(`${base}/big`, { maxBytes: 1000 }), /grande/)
  await assert.rejects(local(`${base}/bomb`, { maxBytes: 1000 }), /grande/)
}))

test('revalida cada redirección y corta los bucles', () => withServer(async (base) => {
  await assert.rejects(local(`${base}/evil`), /no permitid/i)
  await assert.rejects(local(`${base}/loop`), /redirecciones/)
}))

test('corta por tiempo y rechaza errores HTTP', () => withServer(async (base) => {
  await assert.rejects(local(`${base}/slow`, { timeoutMs: 150 }), /tiempo/)
  await assert.rejects(local(`${base}/nada`), /404/)
}))

test('una respuesta 101 no deja la petición colgada', () => withServer(async (base) => {
  const hung = new Promise((_, reject) => setTimeout(() => reject(new Error('COLGADA')), 1500).unref())
  await assert.rejects(Promise.race([local(`${base}/switch`, { timeoutMs: 300 }), hung]), (err: Error) => err.message !== 'COLGADA')
}))
