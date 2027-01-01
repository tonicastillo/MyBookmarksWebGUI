import { DOMParser, type Element, type Node } from '@xmldom/xmldom'

const SVG_NS = 'http://www.w3.org/2000/svg'
const XLINK_NS = 'http://www.w3.org/1999/xlink'

const ELEMENTS = new Set([
  'svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'use',
  'symbol', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'marker', 'image', 'style',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feDropShadow', 'feFlood', 'feFuncA',
  'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feMerge', 'feMergeNode', 'feMorphology', 'feOffset'
])

// Contenedores sin efecto propio: se conserva su contenido como grupo.
const AS_GROUP = new Set(['a', 'switch'])

const ATTRIBUTES = new Set([
  'id', 'class', 'style', 'viewBox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry',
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

/** Solo referencias internas `url(#id)`, sin escapes CSS que oculten otra cosa. */
const isSafeCss = (css: string): boolean =>
  !/[\\<]|@|expression|javascript:/i.test(css) &&
  !/url\(/i.test(css.replace(/url\(\s*["']?#[\w.:-]+["']?\s*\)/gi, ''))

/** El formulario inserta el SVG en la página: los selectores no deben alcanzar el resto de la interfaz. */
const isSafeStylesheet = (css: string): boolean => {
  if (!isSafeCss(css)) return false
  const rules = css.split('}')
  if (rules.pop()?.trim()) return false
  return rules.every((rule) => {
    const [selectors, body, ...rest] = rule.split('{')
    if (body === undefined || rest.length > 0) return false
    return selectors.split(',').every((raw) => {
      const selector = raw.trim()
      return /^[.#][\w-]+$/.test(selector) || (ELEMENTS.has(selector) && selector !== 'svg')
    })
  })
}

const attributeMarkup = (element: Element): string => {
  let out = ''
  for (const attr of Array.from(element.attributes)) {
    const value = attr.value
    if (attr.localName === 'href' && (!attr.namespaceURI || attr.namespaceURI === XLINK_NS)) {
      const allowed = /^#[\w.:-]+$/.test(value) || (element.localName === 'image' && RASTER_DATA.test(value))
      if (allowed) out += ` ${attr.namespaceURI ? 'xlink:href' : 'href'}="${escapeText(value)}"`
      continue
    }
    if (attr.namespaceURI || !ATTRIBUTES.has(attr.name) || !isSafeCss(value)) continue
    out += ` ${attr.name}="${escapeText(value)}"`
  }
  return out
}

const serialize = (node: Node, isRoot = false): string => {
  if (node.nodeType === 3 || node.nodeType === 4) return escapeText(node.nodeValue ?? '')
  if (node.nodeType !== 1) return ''
  const element = node as Element
  if (element.namespaceURI && element.namespaceURI !== SVG_NS) return ''
  const localName = element.localName ?? ''
  const name = AS_GROUP.has(localName) ? 'g' : localName
  if (!ELEMENTS.has(name)) return ''

  if (name === 'style') {
    const css = (element.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '')
    return isSafeStylesheet(css) ? `<style>${css.replace(/&/g, '&amp;')}</style>` : ''
  }
  const namespaces = isRoot ? ` xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}"` : ''
  const children = Array.from(element.childNodes).map((child) => serialize(child)).join('')
  return `<${name}${namespaces}${attributeMarkup(element)}>${children}</${name}>`
}

/** Reconstruye el SVG solo con elementos y atributos conocidos. `null` si no es un SVG válido. */
export const sanitizeSvg = (svg: string): string | null => {
  try {
    const parser = new DOMParser({
      onError: (level, message) => {
        if (level !== 'warning') throw new Error(message)
      }
    })
    const root = parser.parseFromString(svg.replace(/^\uFEFF/, '').trim(), 'text/xml').documentElement
    if (!root || root.localName !== 'svg') return null
    return serialize(root, true) || null
  } catch {
    return null
  }
}
