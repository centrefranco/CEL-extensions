import { isExtensionNode } from './exclusions';

export const FOCUS_CANDIDATES = 'a[href],area[href],button,input,select,textarea,iframe,object,embed,audio[controls],video[controls],summary,[tabindex],[contenteditable]';

/** Visibilité du DOM rendu, sans exclure les cadres ou les zones aria-hidden. */
export function focusRendered(element: Element): boolean {
  if (!element.isConnected || isExtensionNode(element)) return false;
  const view = element.ownerDocument.defaultView!;
  for (let at: Element | null = element; at; at = at.parentElement) {
    if (at.hasAttribute('hidden') || at.hasAttribute('inert')) return false;
    const style = view.getComputedStyle(at);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
    if (at.matches('details:not([open])') && !Array.from(at.children).find(child => child.tagName === 'SUMMARY')?.contains(element)) return false;
  }
  return true;
}

export function tabIndexOf(element: Element): number {
  const attribute = element.getAttribute('tabindex');
  if (attribute !== null && /^\s*[+-]?\d+/u.test(attribute)) return Number.parseInt(attribute, 10);
  if (element.matches('summary')) return element.parentElement?.tagName === 'DETAILS'
    && Array.from(element.parentElement.children).find(child => child.tagName === 'SUMMARY') === element ? 0 : -1;
  if (element.matches('[contenteditable]:not([contenteditable="false"])')) {
    return element.parentElement?.closest('[contenteditable]:not([contenteditable="false"])') ? -1 : 0;
  }
  if (element.matches('a[href],area[href],button,input:not([type="hidden"]),select,textarea,iframe,object,embed,audio[controls],video[controls]')) return 0;
  return -1;
}

export function isTabCandidate(element: Element): boolean {
  if (!focusRendered(element) || element.matches(':disabled,input[type="hidden"]') || tabIndexOf(element) < 0) return false;
  if (element.matches('button,input,select,textarea')) for (let at = element.parentElement; at; at = at.parentElement) {
    if (at.matches('fieldset[disabled]') && !Array.from(at.children).find(child => child.tagName === 'LEGEND')?.contains(element)) return false;
  }
  return true;
}

/** Ordre dans un document. Chaque iframe possède ensuite sa propre séquence. */
export function tabOrder(document: Document): Element[] {
  const candidates = Array.from(document.querySelectorAll(FOCUS_CANDIDATES)).filter(isTabCandidate);
  const radios = new Map<string, Element[]>();
  const formIds = new Map<Element, number>();
  for (const element of candidates) if (element.matches('input[type="radio"][name]') && element.getAttribute('name')) {
    const form = (element as HTMLInputElement).form;
    if (form && !formIds.has(form)) formIds.set(form, formIds.size + 1);
    const key = `${form ? formIds.get(form) : 0}:${element.getAttribute('name')}`;
    const group = radios.get(key) ?? []; group.push(element); radios.set(key, group);
  }
  const omitted = new Set<Element>();
  for (const group of radios.values()) {
    const stop = group.find(element => (element as HTMLInputElement).checked) ?? group[0];
    group.forEach(element => { if (element !== stop) omitted.add(element); });
  }
  return candidates.filter(element => !omitted.has(element)).sort((a, b) => {
    const left = tabIndexOf(a), right = tabIndexOf(b);
    return (left > 0 ? left : Infinity) - (right > 0 ? right : Infinity) || 0;
  });
}
