# MyBookmarks2026

Aplicación Vue para gestionar y visualizar bookmarks personales. Almacenamiento 100% local — sin Notion ni servicios externos.

## Arquitectura

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   Vue Frontend  │ ──► │  Backend (API)   │ ──► │  SQLite local   │
│   (SPA + Cache) │ ◄── │  Express + CRUD  │ ◄── │  + data/images/ │
└─────────────────┘     └──────────────────┘     └─────────────────┘
```

### Frontend (Vue 3 + TypeScript)
- SPA con Vue 3 Composition API
- Pinia para estado, caché localStorage para arranque rápido (TTL 24h)
- Búsqueda y filtrado en cliente
- Vistas: `/` (home), `/edit/:id?` (crear/editar bookmark), `/categories` (gestionar categorías)

### Backend (Node.js + Express + better-sqlite3)
- API REST contra SQLite local
- Sirve imágenes estáticas desde `backend/data/images/` en `/images/{filename}`
- Sin dependencias de red en runtime — la app funciona sin internet. Única excepción: el
  autorrelleno (`backend/src/enrich/`), opcional, que usa OpenRouter con la clave de cada usuario

## Base de datos local

- **Fichero**: `backend/data/bookmarks.db` (SQLite, modo WAL)
- **Imágenes subidas**: `backend/data/images/{bookmarkId}.{ext}`
- **Esquema**: definido inline en `backend/src/db/migrate.ts` (se aplica al arrancar el servidor; usa `CREATE TABLE IF NOT EXISTS`).
- **Backup**: copiar `backend/data/bookmarks.db` y la carpeta `backend/data/images/`. Eso es todo.
- **Inspección manual**: TablePlus, DB Browser for SQLite o `sqlite3 backend/data/bookmarks.db`.

### Tablas

Línea continua: borrar el padre borra los hijos (`ON DELETE CASCADE`). Línea discontinua: la
referencia queda a `NULL` (`ON DELETE SET NULL`). Se omiten `created_at` y `updated_at`.

```mermaid
erDiagram
    users ||--o{ sessions : "user_id"
    users ||--o{ credentials : "user_id"
    users |o--o{ categories : "user_id"
    users |o--o{ bookmarks : "user_id"
    categories |o..o{ categories : "padre_id"
    categories |o..o{ bookmarks : "category_id"
    bookmarks |o--o{ bookmarks : "parent_bookmark_id"
    bookmarks ||--o{ widgets : "bookmark_id"
    bookmarks ||--o{ bookmark_tags : "bookmark_id"
    tags ||--o{ bookmark_tags : "tag_id"

    users {
        TEXT id PK
        TEXT username UK
        TEXT password_hash
        INTEGER is_admin
    }
    sessions {
        TEXT token PK
        TEXT user_id FK
        TEXT expires_at
    }
    credentials {
        TEXT id PK
        TEXT user_id FK
        TEXT type
        TEXT name
        TEXT data "JSON"
    }
    categories {
        TEXT id PK
        TEXT padre_id FK
        TEXT user_id FK
        TEXT name
        INTEGER order
        TEXT color
    }
    bookmarks {
        TEXT id PK
        TEXT parent_bookmark_id FK
        TEXT category_id FK
        TEXT user_id FK
        TEXT name
        TEXT url
        TEXT alternate_urls "JSON"
        TEXT subtitle
        INTEGER visible_at_start
        INTEGER is_mega_card
        INTEGER valoration
        TEXT color
        TEXT image_filename
        TEXT image_url
        REAL image_scale
        TEXT image_bg_color
        TEXT image_bg_color2
        TEXT search_placeholder
        TEXT search_url_template
        TEXT resboard "JSON"
    }
    widgets {
        TEXT id PK
        TEXT bookmark_id FK
        TEXT type
        INTEGER order
        TEXT config "JSON"
    }
    tags {
        INTEGER id PK
        TEXT name UK
    }
    bookmark_tags {
        TEXT bookmark_id PK, FK
        INTEGER tag_id PK, FK
    }
```

- `tags` no tiene `user_id`: las etiquetas son comunes a todos los usuarios.
- Los widgets de Unraid guardan `credentialId` dentro del JSON `config`, sin clave foránea.
- `bookmarks_fts(name, subtitle, tags)`: tabla virtual FTS5, sin uso aún — la búsqueda sigue siendo cliente.

Los IDs de bookmarks/categorías importados de Notion son los UUID originales. Los creados desde la app usan `nanoid()`.

## Modelo de Datos

Definido en `src/types/index.ts`.

### Bookmark
```typescript
interface Bookmark {
  id: string
  name: string
  url: string                       // vacío si es padre de mega card
  subtitle?: string
  tags: string[]
  categoryId?: string
  visibleAtStart: boolean
  imageUrl?: string                 // URL servida por backend (/images/...) o externa
  alternateUrls?: { title: string; url: string }[]
  isMegaCard: boolean               // grupo: puede ser padre, no puede tener padre
  parentBookmarkId?: string         // mega card: padre del grupo
  color?: string | null             // hex #rrggbb; si falta, se deriva de la categoría o del id
  searchPlaceholder?: string
  searchUrlTemplate?: string        // con {q}
  imageScale?: number | null        // 0.5–1
  imageBgColor?: string | null
  imageBgColor2?: string | null     // null = sin degradado
  resboard?: Record<string, unknown> | null
  valoration?: number | null        // 1, 2, 3 o null (sin valorar); se muestra como estrellas
  widgets?: Widget[]
}
```

### Category
```typescript
interface Category {
  id: string
  name: string
  order: number
  padreId?: string
  color?: string | null
  hijoIds?: string[]
}
```

### Mega cards (grupos)

Un grupo funciona visualmente como una categoría, aunque no lo sea. Este modelo padre-hijo está
reemplazando a las subcategorías (`padreId`), que se usan muy poco: para agrupar bookmarks,
preferir un grupo a una subcategoría nueva.

1. Crea un bookmark "padre" con `isMegaCard = true`, imagen y subtítulo. **Deja `url` vacío** y `visibleAtStart = true`.
2. En cada bookmark hijo, asigna `parentBookmarkId` al padre. Los hijos heredan visibilidad del padre.
3. (Opcional) Búsqueda interna: rellena `searchPlaceholder` y `searchUrlTemplate` (con `{q}`).

## API

| Método | Ruta                              | Descripción                                  |
|--------|-----------------------------------|----------------------------------------------|
| GET    | `/api/bookmarks`                  | Lista todos los bookmarks                    |
| GET    | `/api/bookmarks/:id`              | Un bookmark                                  |
| POST   | `/api/bookmarks`                  | Crear bookmark                               |
| PUT    | `/api/bookmarks/:id`              | Actualizar (parcial)                         |
| DELETE | `/api/bookmarks/:id`              | Borrar bookmark + imagen local si existe     |
| POST   | `/api/bookmarks/:id/image`        | Upload multipart (campo `image`)             |
| DELETE | `/api/bookmarks/:id/image`        | Borrar imagen local                          |
| POST   | `/api/bookmarks/enrich`           | Propone nombre, subtítulo, categoría e icono para una URL (no guarda) |
| GET    | `/api/bookmarks/tags`             | Lista de nombres de tags conocidos           |
| GET    | `/api/categories`                 | Lista todas las categorías                   |
| GET    | `/api/categories/:id`             | Una categoría                                |
| POST   | `/api/categories`                 | Crear categoría                              |
| PUT    | `/api/categories/:id`             | Actualizar (parcial)                         |
| DELETE | `/api/categories/:id`             | Borrar categoría                             |
| GET    | `/images/:filename`               | Imagen estática (desde `backend/data/images/`) |
| GET    | `/api/health`                     | Status check                                 |

Todas las respuestas JSON usan `{ success, data, error? }` (`ApiResponse<T>`).

## Reglas de Negocio

### Vista Principal (Home)
1. **Estado inicial (sin filtros)**: solo bookmarks con `visibleAtStart: true`, agrupados por categoría y ordenados por `category.order`.
2. **Con búsqueda activa**: TODOS los bookmarks que coincidan (ignora `visibleAtStart`).
3. **Con etiquetas activas**: TODOS los bookmarks con esas etiquetas (ignora `visibleAtStart`).
4. **Búsqueda**: difusa (Fuse.js) por nombre, subtitle y tags. Tolera erratas
   y transposiciones, ignora acentos y mayúsculas ("camara" encuentra "Cámara").
   Motor y configuración en `src/composables/useFuzzySearch.ts`; con búsqueda
   activa los resultados se ordenan por relevancia y, a igualdad, primero los grupos y
   después por valoración.
5. **Los grupos van siempre primero**: dentro de cada categoría, y al filtrar por etiquetas o
   categoría, las mega cards aparecen antes que los bookmarks sueltos. Única excepción: con
   búsqueda por texto manda la relevancia. Comparador: `compareMegaCardsFirst` en
   `src/composables/useBookmarkGroups.ts`; el árbol de la extensión aplica la misma regla en `buildTree`.

### Caché frontend
- Al iniciar la app: si hay caché (aunque esté expirada), se muestra al instante; en paralelo se refresca desde el backend.
- Auto-sync (`useAutoSync`, arrancado desde `App.vue` al autenticarse): sincroniza siempre al entrar (una vez por sesión), cada 10 min con la pestaña visible, y al volver a la pestaña si la última sincronización tiene más de 10 min.
- Los stores actualizan localStorage tras cada mutación (create / update / delete) para que el siguiente arranque vea el cambio inmediatamente.

## Estructura del Proyecto

```
backend/
├── data/                              # gitignored: bookmarks.db + images/
├── src/
│   ├── db/
│   │   ├── connection.ts              # singleton Database (better-sqlite3)
│   │   ├── migrate.ts                 # schema inline + runMigrations()
│   │   └── queries/
│   │       ├── bookmarks.ts
│   │       └── categories.ts
│   ├── routes/
│   │   ├── bookmarks.ts               # CRUD + upload imagen
│   │   └── categories.ts              # CRUD
│   ├── types/index.ts
│   └── index.ts                       # boot: runMigrations + express.static + routers
└── package.json

src/
├── api/notion.ts                      # cliente axios + tipos input
├── components/
│   ├── BookmarkCard.vue               # botón Editar → /edit/:id
│   ├── BookmarkForm.vue               # formulario (crear/editar)
│   ├── BookmarkList.vue
│   ├── CategorySection.vue
│   ├── MegaCard.vue, MiniCard.vue
│   ├── SearchBox.vue, TagFilter.vue, Sidebar.vue
│   └── EmptyState.vue, ErrorMessage.vue, LoadingSpinner.vue
├── composables/                       # useBookmarks, useCategories, useCache, etc.
├── stores/
│   ├── bookmarks.ts                   # CRUD methods + invalidate()
│   └── categories.ts
├── views/
│   ├── HomeView.vue
│   ├── EditView.vue
│   └── CategoriesView.vue
├── router/index.ts                    # /, /edit/:id?, /categories
├── App.vue
└── main.ts
```

## Extensión de navegador

`extension/`: extensión MV3 (Chrome y compatibles + Firefox 128+), JS sin build.
Lee `/api/bookmarks` y `/api/categories` con la cookie de sesión, cachea en
`chrome.storage.local`, popup con búsqueda difusa y omnibox `bm`. Detalles en
`extension/README.md`. Si cambia la config de Fuse en `useFuzzySearch.ts`,
replicarla en `extension/lib/search.js`.

## Variables de Entorno

```env
PORT=3003
PUBLIC_BASE_URL=             # vacío en dev (Vite proxy /images → backend)
CREDENTIALS_SECRET=          # openssl rand -base64 32; cifra las claves de OpenRouter
```

## Comandos

```bash
# Frontend
npm run dev
npm run build
npm run lint

# Backend
cd backend
npm run dev
npm run build
npm start
pnpm test                    # node:test, src/*/*.test.ts

# Extensión
node --test extension/lib/page.test.mjs
```

## Convenciones de Código

- Arrow functions para todas las funciones
- Composition API con `<script setup>`
- TypeScript estricto
- Nombres en español para variables de negocio si se prefiere claridad
