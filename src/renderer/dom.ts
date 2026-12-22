type Child = Node | string | null | undefined | false

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, string>> & { class?: string } = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) continue
    if (key === 'class') node.className = value
    else node.setAttribute(key, value)
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    node.append(typeof child === 'string' ? document.createTextNode(child) : child)
  }
  return node
}

// Drawn here, never fetched: no icon theme exists in the renderer.
const PATHS: Readonly<Record<string, string>> = {
  sidebar:
    '<rect x="2" y="3" width="12" height="10" rx="1.5"/><line x1="6" y1="3" x2="6" y2="13"/>',
  tabNew:
    '<rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><line x1="8" y1="5" x2="8" y2="11"/><line x1="5" y1="8" x2="11" y2="8"/>',
  down: '<polyline points="4,6 8,10 12,6"/>',
  plus: '<line x1="8" y1="3" x2="8" y2="13"/><line x1="3" y1="8" x2="13" y2="8"/>',
  chart:
    '<line x1="2.5" y1="13.5" x2="13.5" y2="13.5"/><rect x="3.5" y="8" width="2.4" height="5"/><rect x="6.8" y="4" width="2.4" height="9"/><rect x="10.1" y="6.5" width="2.4" height="6.5"/>',
  gear: '<path d="M6.36 2.96 L6.50 1.16 L9.50 1.16 L9.64 2.96 L10.41 3.28 L11.77 2.10 L13.90 4.23 L12.72 5.59 L13.04 6.36 L14.84 6.50 L14.84 9.50 L13.04 9.64 L12.72 10.41 L13.90 11.77 L11.77 13.90 L10.41 12.72 L9.64 13.04 L9.50 14.84 L6.50 14.84 L6.36 13.04 L5.59 12.72 L4.23 13.90 L2.10 11.77 L3.28 10.41 L2.96 9.64 L1.16 9.50 L1.16 6.50 L2.96 6.36 L3.28 5.59 L2.10 4.23 L4.23 2.10 L5.59 3.28Z" stroke-linejoin="round"/><circle cx="8" cy="8" r="2.2"/>',
  more: '<circle cx="8" cy="3.5" r="0.9"/><circle cx="8" cy="8" r="0.9"/><circle cx="8" cy="12.5" r="0.9"/>',
  check: '<polyline points="3,8.5 6.5,12 13,4.5"/>',
  edit: '<path d="M10.5 2.5l3 3-8 8H2.5v-3z"/>',
  trash: '<path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.7 9h5.6l.7-9"/>',
  exit: '<path d="M9.5 5V3.5a1 1 0 0 0-1-1h-5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1V11"/><line x1="6" y1="8" x2="14" y2="8"/><polyline points="11.5,5.5 14,8 11.5,10.5"/>',
  close: '<line x1="4" y1="4" x2="12" y2="12"/><line x1="12" y1="4" x2="4" y2="12"/>',
  pin: '<path d="M6 2.5h4M7 2.5v3.5L5 9h6L9 6V2.5M8 9v4.5"/>',
  terminal:
    '<rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><polyline points="4,6 6.5,8 4,10"/><line x1="8" y1="10.5" x2="11.5" y2="10.5"/>',
  list: '<circle cx="3" cy="4.5" r="0.7"/><circle cx="3" cy="8" r="0.7"/><circle cx="3" cy="11.5" r="0.7"/><line x1="6" y1="4.5" x2="13.5" y2="4.5"/><line x1="6" y1="8" x2="13.5" y2="8"/><line x1="6" y1="11.5" x2="13.5" y2="11.5"/>',
  up: '<polyline points="4,10 8,6 12,10"/>',
  team: '<circle cx="5.5" cy="5.5" r="2"/><circle cx="11" cy="6.5" r="1.6"/><path d="M1.8 13.5c0-2.2 1.7-3.8 3.7-3.8s3.7 1.6 3.7 3.8"/><path d="M9.6 10.2c.4-.2.9-.3 1.4-.3 1.7 0 3 1.3 3 3.1"/>',
  warning: '<path d="M8 1.8 15 14.2H1z"/><path d="M8 6.2v3.6M8 11.6v.4"/>',
  moon: '<path d="M13 10.3A5.5 5.5 0 0 1 5.7 3 5.5 5.5 0 1 0 13 10.3z"/>',
  trayIn:
    '<path d="M2 9.5v3a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3"/><line x1="8" y1="2" x2="8" y2="9.5"/><polyline points="5,6.5 8,9.5 11,6.5"/>',
}

export function icon(name: keyof typeof PATHS | string, extraClass = ''): SVGSVGElement {
  const wrapper = document.createElement('span')
  wrapper.innerHTML = `<svg class="icon ${extraClass}" viewBox="0 0 16 16" aria-hidden="true">${PATHS[name] ?? ''}</svg>`
  return wrapper.firstElementChild as SVGSVGElement
}

// A redraw that replaces a node between a click's press and its release loses the click: the
// release lands on the new node, so neither gets it. Children equal to the ones shown are kept;
// their listeners are the earlier draw's, so whatever a listener reads must be in its node's
// attributes or text, or a change to it would not count as a change.
export function replaceChanged(parent: Element, children: readonly Node[]): void {
  const now = parent.childNodes
  if (
    now.length === children.length &&
    children.every((child, i) => child.isEqualNode(now[i] ?? null))
  )
    return
  parent.replaceChildren(...children)
}

// The same, child by child: one that changed is replaced alone, so a control beside it keeps its
// click and its focus.
export function replaceEachChanged(parent: Element, children: readonly Node[]): void {
  children.forEach((child, i) => {
    const shown = parent.childNodes[i]
    if (!shown) parent.append(child)
    else if (!child.isEqualNode(shown)) shown.replaceWith(child)
  })
  while (parent.childNodes.length > children.length) parent.lastChild?.remove()
}
