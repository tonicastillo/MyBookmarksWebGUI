import { DOMParser, type Element, type Node } from '@xmldom/xmldom'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'

const ELEMENTS = new Set([
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'use',
  'symbol', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'marker', 'image',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feDropShadow', 'feFlood', 'feFuncA',
  'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset'
])

// Contenedores sin efecto propio: se conserva su contenido como grupo.
const AS_GROUP = new Set(['a', 'switch'])

const ATTRIBUTES = new Set([
  'id', 'viewBox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
  'fx', 'fy', 'fr', 'd', 'points', 'transform', 'preserveAspectRatio', 'pathLength', 'fill', 'fill-opacity', 'fill-rule',
  'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit',
  'stroke-dasharray', 'stroke-dashoffset', 'color', 'opacity', 'display', 'visibility', 'overflow', 'paint-order',
  'vector-effect', 'shape-rendering', 'color-interpolation', 'color-interpolation-filters', 'mix-blend-mode',
  'offset', 'stop-color', 'stop-opacity', 'gradientUnits', 'gradientTransform', 'spreadMethod', 'clip-path', 'clip-rule',
  'clipPathUnits', 'mask', 'mask-type', 'maskUnits', 'maskContentUnits', 'patternUnits', 'patternContentUnits',
  'patternTransform', 'marker-start', 'marker-mid', 'marker-end', 'markerWidth', 'markerHeight', 'markerUnits', 'refX',
  'refY', 'orient', 'filter', 'filterUnits', 'primitiveUnits', 'in', 'in2', 'result', 'mode', 'type', 'values',
  'operator', 'k1', 'k2', 'k3', 'k4', 'radius', 'stdDeviation', 'dx', 'dy', 'flood-color', 'flood-opacity',
  'tableValues', 'slope', 'intercept', 'amplitude', 'exponent', 'font-family', 'font-size', 'font-weight', 'font-style',
  'letter-spacing', 'text-anchor', 'dominant-baseline'
])

const RASTER_DATA = /^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=\s]+$/i

const escapeText = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const MAX_INPUT = 1024 * 1024
const MAX_OUTPUT = 2 * 1024 * 1024
const MAX_CSS_VALUE = 200

// Propiedades que solo afectan al dibujo: nada que posicione, mida o cargue recursos.
const CSS_PROPERTIES = new Set([
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin',
  'stroke-miterlimit', 'stroke-dasharray', 'stroke-dashoffset', 'color', 'opacity', 'display', 'visibility',
  'paint-order', 'stop-color', 'stop-opacity', 'clip-path', 'clip-rule', 'mask', 'mask-type', 'filter', 'flood-color',
  'flood-opacity', 'mix-blend-mode', 'isolation', 'transform', 'enable-background', 'font-family', 'font-size', 'font-weight',
  'font-style', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'color-interpolation-filters', 'vector-effect'
])

const SAFE_FUNCTION =
  /url\(\s*["']?#[\w.:-]+["']?\s*\)|\b(?:rgba?|hsla?|matrix|translate[XY]?|scale[XY]?|rotate|skew[XY]?)\([^()]*\)/gi

/** Sin más funciones que colores, transformaciones y referencias internas `url(#id)`. */
const isSafeValue = (value: string): boolean => {
  if (/[\\<]/.test(value)) return false
  return !value.includes('(') || !value.replace(SAFE_FUNCTION, '').includes('(')
}

type Declarations = Map<string, string>

const parseDeclarations = (css: string): Declarations => {
  const declarations: Declarations = new Map()
  for (const item of css.split(';')) {
    const colon = item.indexOf(':')
    const property = item.slice(0, colon).trim().toLowerCase()
    const value = item.slice(colon + 1).replace('!important', '').trim()
    if (colon < 0 || !value || value.length > MAX_CSS_VALUE) continue
    if (CSS_PROPERTIES.has(property) && isSafeValue(value)) declarations.set(property, value)
  }
  return declarations
}

const stripComments = (css: string): string => {
  let out = ''
  let position = 0
  for (;;) {
    const start = css.indexOf('/*', position)
    if (start < 0) return out + css.slice(position)
    out += css.slice(position, start)
    const end = css.indexOf('*/', start + 2)
    if (end < 0) return out
    position = end + 2
  }
}

/** Reglas por selector (`path`, `.clase`, `#id`). Las demás, y las `@`, se ignoran. */
const parseStylesheet = (raw: string, rules: Map<string, Declarations>): void => {
  const css = stripComments(raw)
  let position = 0
  while (position < css.length) {
    const open = css.indexOf('{', position)
    if (open < 0) return
    // `@import …;` no tiene bloque: el selector empieza tras el último punto y coma.
    const head = css.slice(position, open)
    const selectors = head.slice(head.lastIndexOf(';') + 1)
    let depth = 1
    let end = open + 1
    while (end < css.length && depth > 0) {
      if (css[end] === '{') depth++
      else if (css[end] === '}') depth--
      end++
    }
    position = end
    if (selectors.includes('@')) continue
    const declarations = parseDeclarations(css.slice(open + 1, end - 1))
    for (const item of selectors.split(',')) {
      const selector = item.trim()
      if (!/^[.#]?[\w-]+$/.test(selector)) continue
      const merged = rules.get(selector) ?? new Map<string, string>()
      declarations.forEach((value, property) => merged.set(property, value))
      rules.set(selector, merged)
    }
  }
}

interface Context {
  rules: Map<string, Declarations>
  size: number
}

/**
 * El formulario inserta el SVG en la página, donde `<style>` y `class` afectarían a toda la
 * interfaz. Por eso el CSS se aplica aquí a cada elemento, en orden de especificidad.
 */
const inlineStyle = (element: Element, name: string, { rules }: Context): string => {
  const style: Declarations = new Map()
  const apply = (declarations?: Declarations) => declarations?.forEach((value, property) => style.set(property, value))
  apply(rules.get(name))
  const classes = new Set((element.getAttribute('class') ?? '').split(/\s+/).slice(0, 10))
  classes.forEach((item) => item && apply(rules.get(`.${item}`)))
  const id = element.getAttribute('id')
  if (id) apply(rules.get(`#${id}`))
  apply(parseDeclarations(element.getAttribute('style') ?? ''))
  return Array.from(style, ([property, value]) => `${property}:${value}`).join(';')
}

const attributeMarkup = (element: Element, name: string, context: Context): string => {
  const style = inlineStyle(element, name, context)
  let out = style ? ` style="${escapeText(style)}"` : ''
  for (const attr of Array.from(element.attributes)) {
    const value = attr.value
    if (attr.localName === 'href' && (!attr.namespaceURI || attr.namespaceURI === XLINK_NS)) {
      const allowed = /^#[\w.:-]+$/.test(value) || (element.localName === 'image' && RASTER_DATA.test(value))
      if (allowed) out += ` ${attr.namespaceURI ? 'xlink:href' : 'href'}="${escapeText(value)}"`
      continue
    }
    if (attr.namespaceURI || !ATTRIBUTES.has(attr.name) || !isSafeValue(value)) continue
    out += ` ${attr.name}="${escapeText(value)}"`
  }
  return out
}

const serialize = (node: Node, context: Context, isRoot = false): string => {
  if (node.nodeType === 3 || node.nodeType === 4) return escapeText(node.nodeValue ?? '')
  if (node.nodeType !== 1) return ''
  const element = node as Element
  if (element.namespaceURI && element.namespaceURI !== SVG_NS) return ''
  const localName = element.localName ?? ''
  const name = AS_GROUP.has(localName) ? 'g' : localName
  if (!ELEMENTS.has(name)) return ''

  const namespaces = isRoot ? ` xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}"` : ''
  const open = `<${name}${namespaces}${attributeMarkup(element, name, context)}>`
  context.size += open.length
  if (context.size > MAX_OUTPUT) throw new Error('SVG demasiado grande')
  const children: string[] = []
  for (let child = element.firstChild; child; child = child.nextSibling) children.push(serialize(child, context))
  return `${open}${children.join('')}</${name}>`
}

/** Reconstruye el SVG solo con elementos y atributos conocidos. `null` si no es un SVG válido. */
export const sanitizeSvg = (svg: string): string | null => {
  if (svg.length > MAX_INPUT) return null
  try {
    const parser = new DOMParser({
      onError: (level, message) => {
        if (level !== 'warning') throw new Error(message)
      }
    })
    const root = parser.parseFromString(svg.replace(/^\uFEFF/, '').trim(), 'text/xml').documentElement
    if (!root || root.localName !== 'svg') return null
    const context: Context = { rules: new Map(), size: 0 }
    for (const style of Array.from(root.getElementsByTagName('style'))) parseStylesheet(style.textContent ?? '', context.rules)
    return serialize(root, context, true) || null
  } catch {
    return null
  }
}
