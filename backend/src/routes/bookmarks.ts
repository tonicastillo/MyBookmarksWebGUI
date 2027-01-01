import { Router, type Router as IRouter, type Response } from 'express'
import multer from 'multer'
import path from 'path'
import fs from 'fs'
import { nanoid } from 'nanoid'
import { IMAGES_DIR } from '../db/connection.js'
import {
  getAllBookmarks,
  getBookmarkById,
  insertBookmark,
  updateBookmark,
  deleteBookmark,
  updateImageFilename,
  getImageFilename,
  getAllTags,
  type BookmarkInput
} from '../db/queries/bookmarks.js'
import { getAllCategories } from '../db/queries/categories.js'
import { getCredentialsByUser } from '../db/queries/credentials.js'
import { enrichBookmark, type EnrichResult } from '../enrich/index.js'
import { getOpenRouterConfig, OPENROUTER_TYPE } from '../lib/openrouterCredential.js'
import { SecretError } from '../lib/secrets.js'
import type { AlternateUrl, ApiResponse, Bookmark } from '../types/index.js'

const router: IRouter = Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
})

const ALLOWED_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/gif': 'gif',
  'image/avif': 'avif'
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/
const CSS_COLOR_RE = /^(#[0-9a-fA-F]{3,8}|rgb\([^)]+\)|rgba\([^)]+\)|hsl\([^)]+\)|hsla\([^)]+\))$/

const sendError = (res: Response, status: number, message: string, details?: Record<string, unknown>) => {
  const response: ApiResponse<null> = { success: false, data: null, error: message }
  if (details) response.details = details
  res.status(status).json(response)
}

const validateColor = (color: unknown): string | null | undefined => {
  if (color === undefined) return undefined
  if (color === null) return null
  if (typeof color === 'string' && HEX_COLOR_RE.test(color)) return color
  throw new Error('color debe ser hex #rrggbb o null')
}

const validateBgColor = (value: unknown): string | null | undefined => {
  if (value === undefined) return undefined
  if (value === null || value === '') return null
  if (typeof value === 'string' && CSS_COLOR_RE.test(value.trim())) return value.trim()
  throw new Error('color de fondo debe ser hex, rgb(a) o hsl(a)')
}

const validateScale = (value: unknown): number | null | undefined => {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('image_scale debe ser numérico')
  }
  if (value < 0.5 || value > 1) {
    throw new Error('image_scale debe estar entre 0.5 y 1')
  }
  return value
}

const validateResboard = (value: unknown): Record<string, unknown> | null | undefined => {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('resboard debe ser un objeto JSON o null')
  }
  return value as Record<string, unknown>
}

const validateAlternateUrls = (value: unknown): AlternateUrl[] | null | undefined => {
  if (value === undefined) return undefined
  if (value === null) return null
  if (!Array.isArray(value)) {
    throw new Error('alternateUrls debe ser un array o null')
  }
  const list: AlternateUrl[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error('cada alternateUrl debe ser un objeto { title, url }')
    }
    const obj = item as { title?: unknown; url?: unknown }
    const url = typeof obj.url === 'string' ? obj.url.trim() : ''
    if (!url) continue
    const title = typeof obj.title === 'string' ? obj.title.trim() : ''
    list.push({ title, url })
  }
  return list
}

const validateValoration = (value: unknown): number | null | undefined => {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 3) {
    throw new Error('valoration debe ser 1, 2, 3 o null')
  }
  return value
}

const sanitizeBookmarkInput = (input: BookmarkInput): BookmarkInput => {
  const color = validateColor(input.color)
  const resboard = validateResboard(input.resboard)
  const imageScale = validateScale(input.imageScale)
  const imageBgColor = validateBgColor(input.imageBgColor)
  const imageBgColor2 = validateBgColor(input.imageBgColor2)
  const alternateUrls = validateAlternateUrls(input.alternateUrls)
  const valoration = validateValoration(input.valoration)
  const patch: BookmarkInput = { ...input }
  if (color !== undefined) patch.color = color
  if (resboard !== undefined) patch.resboard = resboard
  if (imageScale !== undefined) patch.imageScale = imageScale
  if (imageBgColor !== undefined) patch.imageBgColor = imageBgColor
  if (imageBgColor2 !== undefined) patch.imageBgColor2 = imageBgColor2
  if (alternateUrls !== undefined) patch.alternateUrls = alternateUrls
  if (valoration !== undefined) patch.valoration = valoration
  if (patch.isMegaCard === true) patch.parentBookmarkId = null
  return patch
}

router.get('/', (req, res) => {
  try {
    const bookmarks = getAllBookmarks(req.user!.id)
    const response: ApiResponse<Bookmark[]> = { success: true, data: bookmarks }
    res.json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 500, err instanceof Error ? err.message : 'Unknown error')
  }
})

router.get('/tags', (req, res) => {
  try {
    const response: ApiResponse<string[]> = { success: true, data: getAllTags(req.user!.id) }
    res.json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 500, err instanceof Error ? err.message : 'Unknown error')
  }
})

const isHttpUrl = (value: unknown): value is string => {
  if (typeof value !== 'string') return false
  try {
    return /^https?:$/.test(new URL(value).protocol)
  } catch {
    return false
  }
}

// Propone datos para un bookmark a partir de su URL. No guarda nada.
router.post('/enrich', async (req, res) => {
  try {
    const body = req.body as { url?: unknown; page?: unknown }
    if (!isHttpUrl(body?.url)) return sendError(res, 400, 'url debe ser una dirección http o https')

    const userId = req.user!.id
    const credential = getCredentialsByUser(userId, OPENROUTER_TYPE)[0]
    if (!credential) {
      return sendError(res, 409, 'Añade tu clave de OpenRouter para usar el autorrelleno', { code: 'OPENROUTER_KEY_MISSING' })
    }
    const config = getOpenRouterConfig(credential.data)
    const data = await enrichBookmark({ url: body.url, page: body.page }, { categories: getAllCategories(userId), config })
    const response: ApiResponse<EnrichResult> = { success: true, data }
    res.json(response)
  } catch (err) {
    if (err instanceof SecretError) {
      return sendError(res, 409, 'No se puede leer tu clave de OpenRouter. Vuelve a introducirla.', { code: 'OPENROUTER_KEY_UNREADABLE' })
    }
    console.error(err)
    sendError(res, 500, err instanceof Error ? err.message : 'Unknown error')
  }
})

router.get('/:id', (req, res) => {
  const bookmark = getBookmarkById(req.params.id, req.user!.id)
  if (!bookmark) return sendError(res, 404, 'Bookmark no encontrado')
  const response: ApiResponse<Bookmark> = { success: true, data: bookmark }
  res.json(response)
})

router.post('/', (req, res) => {
  try {
    const input = req.body as BookmarkInput
    if (!input?.name || typeof input.name !== 'string') {
      return sendError(res, 400, 'name es obligatorio')
    }
    const sanitized = sanitizeBookmarkInput(input)
    const id = nanoid()
    const bookmark = insertBookmark(id, sanitized, req.user!.id)
    const response: ApiResponse<Bookmark> = { success: true, data: bookmark }
    res.status(201).json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 400, err instanceof Error ? err.message : 'Unknown error')
  }
})

router.put('/:id', (req, res) => {
  try {
    const sanitized = sanitizeBookmarkInput(req.body as BookmarkInput)
    const bookmark = updateBookmark(req.params.id, sanitized, req.user!.id)
    if (!bookmark) return sendError(res, 404, 'Bookmark no encontrado')
    const response: ApiResponse<Bookmark> = { success: true, data: bookmark }
    res.json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 400, err instanceof Error ? err.message : 'Unknown error')
  }
})

router.delete('/:id', (req, res) => {
  try {
    const userId = req.user!.id
    const filename = getImageFilename(req.params.id, userId)
    const ok = deleteBookmark(req.params.id, userId)
    if (!ok) return sendError(res, 404, 'Bookmark no encontrado')
    if (filename) {
      const filepath = path.join(IMAGES_DIR, filename)
      if (fs.existsSync(filepath)) fs.unlinkSync(filepath)
    }
    const response: ApiResponse<{ id: string }> = { success: true, data: { id: req.params.id } }
    res.json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 500, err instanceof Error ? err.message : 'Unknown error')
  }
})

router.post('/:id/image', upload.single('image'), (req, res) => {
  try {
    if (!req.file) return sendError(res, 400, 'No se ha subido ningún archivo')

    const ext = ALLOWED_MIME[req.file.mimetype]
    if (!ext) return sendError(res, 400, `Mime no soportado: ${req.file.mimetype}`)

    const userId = req.user!.id
    const bookmark = getBookmarkById(req.params.id, userId)
    if (!bookmark) return sendError(res, 404, 'Bookmark no encontrado')

    const previous = getImageFilename(req.params.id, userId)
    const filename = `${req.params.id}.${ext}`
    fs.writeFileSync(path.join(IMAGES_DIR, filename), req.file.buffer)

    if (previous && previous !== filename) {
      const oldPath = path.join(IMAGES_DIR, previous)
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath)
    }

    updateImageFilename(req.params.id, userId, filename)
    const updated = getBookmarkById(req.params.id, userId)!
    const response: ApiResponse<Bookmark> = { success: true, data: updated }
    res.json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 500, err instanceof Error ? err.message : 'Unknown error')
  }
})

router.delete('/:id/image', (req, res) => {
  try {
    const userId = req.user!.id
    const filename = getImageFilename(req.params.id, userId)
    if (filename) {
      const filepath = path.join(IMAGES_DIR, filename)
      if (fs.existsSync(filepath)) fs.unlinkSync(filepath)
      updateImageFilename(req.params.id, userId, null)
    }
    const updated = getBookmarkById(req.params.id, userId)
    if (!updated) return sendError(res, 404, 'Bookmark no encontrado')
    const response: ApiResponse<Bookmark> = { success: true, data: updated }
    res.json(response)
  } catch (err) {
    console.error(err)
    sendError(res, 500, err instanceof Error ? err.message : 'Unknown error')
  }
})

export default router
