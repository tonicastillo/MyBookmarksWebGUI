// Spike de editor de layouts — modelo y datos SOLO para el prototipo.
// No es el modelo definitivo; sirve para validar la sensación de uso.
// El campo `kind` deja la puerta abierta a contenidos heterogéneos en el futuro
// (no solo bookmarks: notas, widgets, etc.).
//
// Jerarquía: Grupo (sección con título + divisoria opcional)
//              └─ Caja (LayoutContainer: grid con nº de columnas configurable)
//                   └─ Item (bookmark / nota / widget)

export type LayoutItemKind = 'bookmark' | 'note' | 'placeholder'

export interface LayoutItem {
  id: string
  kind: LayoutItemKind
  label: string
}

// "Caja": tarjeta gris con un grid de items. Ocupa `span` columnas del grupo.
export interface LayoutContainer {
  id: string
  title: string
  span: number // 1–GRID_COLUMNS
  items: LayoutItem[]
}

// "Grupo": sección vertical con título y línea divisoria opcional. Sin chrome.
export interface LayoutGroup {
  id: string
  title: string
  divider: boolean
  cajas: LayoutContainer[]
}

// Número de columnas del grid de cada grupo y máximo span por caja.
export const GRID_COLUMNS = 4

const id = (): string => crypto.randomUUID()

export const crearItem = (
  label = 'Nuevo elemento',
  kind: LayoutItemKind = 'placeholder'
): LayoutItem => ({
  id: id(),
  kind,
  label
})

export const crearBloque = (title = 'Nueva caja', span = 1): LayoutContainer => ({
  id: id(),
  title,
  span,
  items: []
})

export const crearGrupo = (title = 'Nuevo grupo'): LayoutGroup => ({
  id: id(),
  title,
  divider: true,
  cajas: []
})

export const layoutInicial = (): LayoutGroup[] => [
  {
    id: id(),
    title: 'Trabajo',
    divider: true,
    cajas: [
      {
        id: id(),
        title: 'Proyectos',
        span: 2,
        items: [
          { id: id(), kind: 'bookmark', label: 'Jira' },
          { id: id(), kind: 'bookmark', label: 'Confluence' }
        ]
      },
      {
        id: id(),
        title: 'Docs',
        span: 1,
        items: [
          { id: id(), kind: 'bookmark', label: 'MDN' },
          { id: id(), kind: 'note', label: 'Probar drag entre grupos' }
        ]
      }
    ]
  },
  {
    id: id(),
    title: 'Personal',
    divider: true,
    cajas: [
      {
        id: id(),
        title: 'Favoritos',
        span: 2,
        items: [
          { id: id(), kind: 'bookmark', label: 'GitHub' },
          { id: id(), kind: 'bookmark', label: 'Hacker News' }
        ]
      },
      {
        id: id(),
        title: 'Notas',
        span: 1,
        items: [
          { id: id(), kind: 'note', label: 'Pensar el modelo de widgets' }
        ]
      }
    ]
  }
]
