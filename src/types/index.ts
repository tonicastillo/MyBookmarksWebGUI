export interface Widget {
  id: string
  bookmarkId: string
  type: string
  order: number
  config: Record<string, unknown>
}

export interface AlternateUrl {
  title: string
  url: string
}

export interface Bookmark {
  id: string
  name: string
  url: string
  subtitle?: string
  tags: string[]
  categoryId?: string
  visibleAtStart: boolean
  imageUrl?: string

  // URLs alternativas — lista de pares { título, url }.
  alternateUrls?: AlternateUrl[]

  // Marca explícita: este bookmark actúa como padre/contenedor de mega card.
  // Una mega card no puede tener `parentBookmarkId`. Solo bookmarks con
  // `isMegaCard === true` son candidatos válidos como padre.
  isMegaCard: boolean

  // Mega card grouping (parent bookmark has no url; children reference parent.id)
  parentBookmarkId?: string

  // Hex accent color (#rrggbb). When absent, derived from category or id hash.
  color?: string | null

  // Inline site search: opens searchUrlTemplate.replace('{q}', encodeURIComponent(query)) in a new tab.
  searchPlaceholder?: string
  searchUrlTemplate?: string

  // Image styling overrides. imageScale 0.5–1; bg colors any CSS color string.
  // Si imageBgColor2 es null/undefined no hay degradado.
  imageScale?: number | null
  imageBgColor?: string | null
  imageBgColor2?: string | null

  // Generic JSON metadata for the resboard feature.
  resboard?: Record<string, unknown> | null

  // Valoración en estrellas: 1, 2, 3 o ausente (sin valorar).
  // Los bookmarks mejor valorados aparecen primero al buscar por texto o tags.
  valoration?: number | null

  widgets?: Widget[]
}

export interface Category {
  id: string
  name: string
  order: number
  padreId?: string
  color?: string | null
  hijoIds?: string[]
}

export interface CacheData<T> {
  data: T
  timestamp: number
}

export interface ApiResponse<T> {
  success: boolean
  data: T
  error?: string
  details?: Record<string, unknown>
}

export interface Credential {
  id: string
  userId: string
  type: string
  name: string
  data: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

/** Datos propuestos por el servidor a partir de una URL. */
export interface EnrichResult {
  name: string
  subtitle: string
  categoryId: string | null
  icon: { dataUrl: string; mime: string; source: string } | null
  warnings: Array<{ code: string; message: string }>
}
