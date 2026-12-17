export const ROOT_ATTRIBUTE = 'data-web-audit-root';

const technical = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'HEAD', 'IFRAME', 'OBJECT', 'EMBED', 'CANVAS', 'SVG']);
const textOnly = new Set(['CODE', 'PRE', 'INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

export type StyleReader = (element: Element) => CSSStyleDeclaration | null;

export const readStyle: StyleReader = (element) => element.ownerDocument.defaultView?.getComputedStyle(element) ?? null;

/** Lectures partagées pendant une tranche synchrone, jamais entre deux tâches du navigateur. */
export function createPageReadCache(source: StyleReader = readStyle) {
  let styles = new WeakMap<Element, CSSStyleDeclaration | null>();
  let text = new WeakMap<Element, boolean>();
  let images = new WeakMap<Element, boolean>();
  let editable = new WeakMap<Element, boolean>();
  let active = true;
  const style: StyleReader = element => {
    if (!active) return source(element);
    if (!styles.has(element)) styles.set(element, source(element));
    return styles.get(element) ?? null;
  };
  const isEditableCached = (element: Element): boolean => {
    if (editable.has(element)) return editable.get(element)!;
    const value = element.getAttribute('contenteditable')?.toLowerCase();
    const result = value === 'false' ? false : value === '' || value === 'true' || value === 'plaintext-only'
      ? true : !!element.parentElement && isEditableCached(element.parentElement);
    editable.set(element, result);
    return result;
  };
  // Les règles héritées sont calculées une seule fois par ancêtre dans cette tranche.
  // La fermeture de details s'applique à l'arête parent/enfant afin de laisser passer summary.
  const treeExcluded = (element: Element, kind: 'text' | 'image'): boolean => {
    const cache = kind === 'text' ? text : images;
    if (cache.has(element)) return cache.get(element)!;
    const parent = element.parentElement;
    const tag = element.tagName.toUpperCase();
    let result = element.hasAttribute(ROOT_ATTRIBUTE) || technical.has(tag)
      || kind === 'text' && textOnly.has(tag) || element.hasAttribute('hidden');
    if (!result && parent) {
      result = treeExcluded(parent, kind);
      if (!result && parent.tagName === 'DETAILS' && !parent.hasAttribute('open')) {
        result = Array.from(parent.children).find(child => child.tagName === 'SUMMARY') !== element;
      }
    }
    if (!result) {
      const computed = style(element);
      result = computed?.display === 'none' || computed?.visibility === 'hidden' || computed?.visibility === 'collapse';
    }
    cache.set(element, result);
    return result;
  };
  return {
    style,
    excluded(element: Element, kind: 'text' | 'image' = 'text'): boolean {
      if (!active) return isExcluded(element, kind, source);
      return treeExcluded(element, kind)
        || element.tagName === 'DETAILS' && !element.hasAttribute('open')
        || kind === 'text' && isEditableCached(element);
    },
    clear() { styles = new WeakMap(); text = new WeakMap(); images = new WeakMap(); editable = new WeakMap(); },
    release() { this.clear(); active = false; },
  };
}

export function isExtensionNode(node: Node): boolean {
  const element = node.nodeType === 1 ? node as Element : node.parentElement;
  return element?.closest(`[${ROOT_ATTRIBUTE}]`) != null;
}

function isEditable(element: Element): boolean {
  let ancestor: Element | null = element;
  while (ancestor) {
    if (ancestor.hasAttribute('contenteditable')) {
      const value = ancestor.getAttribute('contenteditable')?.toLowerCase();
      if (value === 'false') return false;
      if (value === '' || value === 'true' || value === 'plaintext-only') return true;
    }
    ancestor = ancestor.parentElement;
  }
  return false;
}

/** La visibilité et les exclusions sont celles proposées pour le prototype. */
export function isExcluded(element: Element, kind: 'text' | 'image' = 'text', style: StyleReader = readStyle): boolean {
  if (isExtensionNode(element)) return true;
  if (kind === 'text' && isEditable(element)) return true;
  let ancestor: Element | null = element;
  while (ancestor) {
    const tag = ancestor.tagName.toUpperCase();
    if (technical.has(tag) || (kind === 'text' && textOnly.has(tag))) return true;
    if (ancestor.hasAttribute('hidden')) return true;
    const computed = style(ancestor);
    if (computed?.display === 'none' || computed?.visibility === 'hidden' || computed?.visibility === 'collapse') return true;
    if (ancestor.tagName === 'DETAILS' && !ancestor.hasAttribute('open')) {
      const summary = Array.from(ancestor.children).find(child => child.tagName === 'SUMMARY');
      if (!summary?.contains(element)) return true;
    }
    ancestor = ancestor.parentElement;
  }
  return false;
}
