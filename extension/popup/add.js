// Panel «Añadir esta página»: datos de la pestaña al instante y propuesta del servidor después.
import { AuthError, createBookmark, enrich, uploadImage } from '../lib/data.js'
import { categoryOptions, findDuplicate, readActivePage } from '../lib/page.js'

const $ = (id) => document.getElementById(id)
const panel = $('add')
const form = $('add-form')
const duplicateEl = $('add-duplicate')
const nameInput = $('add-name')
const subtitleInput = $('add-subtitle')
const categorySelect = $('add-category')
const iconEl = $('add-icon')
const statusEl = $('add-status')
const saveBtn = $('add-save')

const KEY_ERRORS = new Set(['OPENROUTER_KEY_MISSING', 'OPENROUTER_KEY_UNREADABLE'])

// Sesión del panel abierto. Las respuestas que lleguen para otra sesión se descartan.
let current = null

const setStatus = (message, link) => {
  statusEl.replaceChildren(document.createTextNode(message))
  if (link) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'link'
    button.textContent = link.label
    button.addEventListener('click', () => openTab(link.url))
    statusEl.append(' ', button)
  }
  statusEl.hidden = !message
}

const openTab = async (url) => {
  await chrome.tabs.create({ url })
  window.close()
}

const setIcon = (dataUrl) => {
  iconEl.hidden = !dataUrl
  if (dataUrl) iconEl.src = dataUrl
  else iconEl.removeAttribute('src')
}

const fillCategories = (categories) => {
  const none = new Option('Sin categoría', '')
  const options = categoryOptions(categories).map(({ id, name, depth }) => new Option(`${'\u00a0\u00a0\u00a0'.repeat(depth)}${name}`, id))
  categorySelect.replaceChildren(none, ...options)
}

export const closeAddPanel = () => {
  const { onClose } = current ?? {}
  current = null
  panel.hidden = true
  document.body.classList.remove('adding')
  onClose?.()
}

const applyProposal = (session, result) => {
  // Solo se cambia lo que el usuario no haya tocado.
  if (!session.touched.has(nameInput) && result.name) nameInput.value = result.name
  if (!session.touched.has(subtitleInput) && result.subtitle) subtitleInput.value = result.subtitle
  if (!session.touched.has(categorySelect) && result.categoryId) {
    categorySelect.value = result.categoryId
    if (categorySelect.selectedIndex < 0) categorySelect.value = '' // categoría que aún no está en caché
  }
  session.icon = result.icon?.dataUrl ?? null
  setIcon(session.icon)
  setStatus(result.warnings.map((w) => w.message).join(' · '))
}

const requestProposal = async (session) => {
  setStatus('Obteniendo datos…')
  try {
    const result = await enrich(session.serverUrl, session.url, session.page)
    if (current === session) applyProposal(session, result)
  } catch (err) {
    if (current !== session) return
    if (err instanceof AuthError) {
      closeAddPanel()
      session.onAuthError()
    } else if (KEY_ERRORS.has(err.code)) {
      setStatus(`${err.message}.`.replace('..', '.'), { label: 'Abrir Conexiones', url: `${session.serverUrl}/settings/credentials` })
    } else {
      setStatus(`No se han podido obtener los datos: ${err.message}`)
    }
  }
}

const save = async (session) => {
  const name = nameInput.value.trim()
  if (!name) return
  saveBtn.disabled = true
  try {
    const bookmark = await createBookmark(session.serverUrl, {
      name,
      url: session.url,
      subtitle: subtitleInput.value.trim() || null,
      categoryId: categorySelect.value || null,
      visibleAtStart: false,
      tags: []
    })
    let message = 'Guardado en MyBookmarks'
    if (session.icon) {
      try {
        await uploadImage(session.serverUrl, bookmark.id, session.icon)
      } catch {
        message = 'Guardado, pero sin icono'
      }
    }
    if (current === session) closeAddPanel()
    await session.onSaved(message)
  } catch (err) {
    if (err instanceof AuthError) {
      closeAddPanel()
      session.onAuthError()
    } else if (current === session) {
      setStatus(`No se ha podido guardar: ${err.message}`)
    }
  } finally {
    saveBtn.disabled = false
  }
}

/** Abre el panel con la pestaña activa. */
export const openAddPanel = async ({ serverUrl, cache, onSaved, onAuthError, onClose }) => {
  const active = await readActivePage()
  if (!active) return
  const session = { ...active, serverUrl, onSaved, onAuthError, onClose, touched: new Set(), icon: null }
  current = session
  document.body.classList.add('adding')
  panel.hidden = false
  saveBtn.disabled = false
  setIcon(null)
  setStatus('')

  const duplicate = findDuplicate(cache.bookmarks, session.url)
  duplicateEl.hidden = !duplicate
  form.hidden = Boolean(duplicate)
  if (duplicate) {
    $('add-duplicate-name').textContent = duplicate.name
    const openBtn = $('add-open')
    openBtn.onclick = () => openTab(`${serverUrl}/edit/${duplicate.id}`)
    openBtn.focus()
    return
  }

  $('add-url').textContent = session.url
  fillCategories(cache.categories)
  nameInput.value = session.page.title.trim() || new URL(session.url).hostname.replace(/^www\./, '')
  subtitleInput.value = session.page.description.trim()
  categorySelect.value = ''
  nameInput.focus()
  await requestProposal(session)
}

for (const field of [nameInput, subtitleInput, categorySelect]) {
  field.addEventListener('input', () => current?.touched.add(field))
}
form.addEventListener('submit', (event) => {
  event.preventDefault()
  if (current && !saveBtn.disabled) save(current)
})
panel.querySelectorAll('[data-add-close]').forEach((button) => button.addEventListener('click', closeAddPanel))
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !current) return
  event.preventDefault()
  closeAddPanel()
})
