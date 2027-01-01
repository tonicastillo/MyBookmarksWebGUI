import { lookup as dnsLookup, type LookupAddress } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP, type LookupFunction } from 'node:net'
import type { Readable } from 'node:stream'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'

export interface FetchedResource {
  finalUrl: string
  mime: string
  charset?: string
  body: Buffer
}

export type Fetcher = (
  url: string,
  opts?: { maxBytes?: number; timeoutMs?: number; accept?: string }
) => Promise<FetchedResource>

const MAX_REDIRECTS = 5
const USER_AGENT = 'Mozilla/5.0 (compatible; BookmarkPreview/1.0)'

const blocked = new BlockList()
const IPV4_RANGES: Array<[string, number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]
]
// Incluye NAT64 y 6to4: pueden llevar dentro una IPv4 privada.
const IPV6_RANGES: Array<[string, number]> = [
  ['::', 128], ['::1', 128], ['64:ff9b::', 96], ['64:ff9b:1::', 48], ['2001:db8::', 32], ['2002::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]
]
IPV4_RANGES.forEach(([net, prefix]) => blocked.addSubnet(net, prefix, 'ipv4'))
IPV6_RANGES.forEach(([net, prefix]) => blocked.addSubnet(net, prefix, 'ipv6'))

/** `::ffff:a.b.c.d` en cualquiera de sus formas → `a.b.c.d`. */
const mappedIpv4 = (ip: string): string | null => {
  const canonical = new URL(`http://[${ip}]`).hostname
  const match = canonical.match(/^\[::ffff:([0-9a-f]+):([0-9a-f]+)\]$/)
  if (!match) return null
  const high = Number.parseInt(match[1], 16)
  const low = Number.parseInt(match[2], 16)
  return [high >> 8, high & 255, low >> 8, low & 255].join('.')
}

export const isBlockedAddress = (ip: string): boolean => {
  const address = ip.split('%')[0]
  const family = isIP(address)
  if (family === 4) return blocked.check(address, 'ipv4')
  if (family !== 6) return true
  const ipv4 = mappedIpv4(address)
  return ipv4 ? blocked.check(ipv4, 'ipv4') : blocked.check(address, 'ipv6')
}

const notAllowed = (host: string): Error => new Error(`Dirección no permitida: ${host}`)

/** Resuelve y comprueba en el mismo paso: se conecta exactamente a la IP validada. */
const guardedLookup = (isBlocked: (ip: string) => boolean): LookupFunction => (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, result) => {
    const addresses = (result ?? []) as LookupAddress[]
    if (err) return callback(err, '', 0)
    if (addresses.length === 0 || addresses.some((a) => isBlocked(a.address))) {
      return callback(notAllowed(hostname), '', 0)
    }
    if (options.all) return callback(null, addresses)
    callback(null, addresses[0].address, addresses[0].family)
  })
}

const parseTarget = (raw: string, isBlocked: (ip: string) => boolean): URL => {
  const url = new URL(raw)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`Protocolo no permitido: ${url.protocol}`)
  // Las IP literales no pasan por lookup.
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && isBlocked(host)) throw notAllowed(host)
  return url
}

const openRequest = (url: URL, lookup: LookupFunction, signal: AbortSignal, accept: string) =>
  new Promise<http.IncomingMessage>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http
    client
      .get(url, {
        agent: false,
        lookup,
        signal,
        headers: { 'User-Agent': USER_AGENT, Accept: accept, 'Accept-Encoding': 'gzip, deflate, br', 'Accept-Language': 'es,en;q=0.8' }
      }, resolve)
      .on('error', reject)
      // Un 101 cierra la petición sin 'response' ni 'error'. Tras resolver no tiene efecto.
      .on('close', () => reject(new Error('Conexión cerrada sin respuesta')))
  })

const readBody = (response: http.IncomingMessage, maxBytes: number) =>
  new Promise<Buffer>((resolve, reject) => {
    const encoding = response.headers['content-encoding']?.trim().toLowerCase()
    const decoder = encoding === 'gzip' || encoding === 'x-gzip' ? createGunzip()
      : encoding === 'br' ? createBrotliDecompress()
        : encoding === 'deflate' ? createInflate()
          : null
    const stream: Readable = decoder ? response.pipe(decoder) : response
    const chunks: Buffer[] = []
    let size = 0
    const fail = (err: Error) => {
      response.destroy()
      decoder?.destroy()
      reject(err)
    }
    response.on('error', fail)
    stream.on('error', fail)
    stream.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > maxBytes) return fail(new Error('Respuesta demasiado grande'))
      chunks.push(chunk)
    })
    stream.on('end', () => resolve(Buffer.concat(chunks)))
  })

/** El criterio de bloqueo se recibe para poder probar contra un servidor local. */
export const createFetcher = (isBlocked: (ip: string) => boolean): Fetcher => {
  const lookup = guardedLookup(isBlocked)
  return async (rawUrl, { maxBytes = 2 * 1024 * 1024, timeoutMs = 8000, accept = '*/*' } = {}) => {
    const signal = AbortSignal.timeout(timeoutMs)
    try {
      let url = parseTarget(rawUrl, isBlocked)
      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const response = await openRequest(url, lookup, signal, accept)
        const status = response.statusCode ?? 0
        const location = response.headers.location
        if (status >= 300 && status < 400 && location) {
          response.destroy()
          url = parseTarget(new URL(location, url).href, isBlocked)
          continue
        }
        if (status < 200 || status >= 300) {
          response.destroy()
          throw new Error(`Respuesta HTTP ${status}`)
        }
        const contentType = response.headers['content-type'] ?? ''
        const body = await readBody(response, maxBytes)
        return {
          finalUrl: url.href,
          mime: contentType.split(';')[0].trim().toLowerCase(),
          charset: contentType.match(/charset\s*=\s*["']?([^"';\s]+)/i)?.[1].toLowerCase(),
          body
        }
      }
      throw new Error('Demasiadas redirecciones')
    } catch (err) {
      if (signal.aborted) throw new Error('Se ha agotado el tiempo de espera')
      throw err
    }
  }
}

export const safeFetch: Fetcher = createFetcher(isBlockedAddress)
