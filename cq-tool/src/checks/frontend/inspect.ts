import { computeAccessibleName } from 'dom-accessibility-api';
import type { AuditResult, CheckId, TextBlock } from '../../core/types';
import { FRONTEND_CHECKS } from './catalogue';
import { createPageReadCache, isExcluded, isExtensionNode, readStyle, type StyleReader } from '../../page/exclusions';
import { inspectAccessibility } from './accessibility';
import { inspectCq } from './cq';
import { auditClasses } from '../../page/scroll-presentation';

const ids = new WeakMap<Element, number>();
let nextId = 1;
const idFor = (element: Element) => {
  if (!ids.has(element)) ids.set(element, nextId++);
  return ids.get(element)!;
};
const clean = (value: string | null) => (value ?? '').replace(/\s+/gu, ' ').trim();
const rendered = (element: Element) => !isExcluded(element, 'image');
const exposed = (element: Element) => rendered(element) && !element.closest('[aria-hidden="true"], [inert]');
const name = (element: Element) => clean(computeAccessibleName(element, { computedStyleSupportsPseudoElements: true }));
const headingsIn = (document: Document) => Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).filter(rendered);
const fieldSelector = 'input,select,textarea,[role="textbox"],[role="combobox"],[role="checkbox"],[role="radio"],[role="switch"],[role="slider"],[role="spinbutton"]';
const isField = (element: Element) => element.matches(fieldSelector)
  && !element.matches('input[type="hidden"],input[type="submit"],input[type="reset"],input[type="button"],input[type="image"]');
const labelable = (element: Element | null) => !!element?.matches('button,input:not([type="hidden"]),meter,output,progress,select,textarea');
const fingerprint = (element: Element) => Array.from(element.attributes).flatMap(attr => {
  if (attr.name !== 'class') return [`${attr.name}\u0000${attr.value}`];
  const classes = auditClasses(element, attr.value);
  return classes ? [`class\u0000${classes}`] : [];
}).join('\u0001') + '\u0002' + (isField(element) ? '' : element.textContent ?? '');
const privateContent = `${fieldSelector},[contenteditable]:not([contenteditable="false"])`;
function textWithoutFields(element: Element): string {
  if (element.matches(privateContent)) return '';
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(`${privateContent},script,style,noscript,template`).forEach(field => field.remove());
  return clean(copy.textContent);
}
function brokenAnchor(element: Element): boolean {
  const href = element.getAttribute('href');
  if (!href?.includes('#')) return false;
  try {
    const url = new URL(href, element.ownerDocument.baseURI), current = new URL(element.ownerDocument.URL);
    if (url.origin !== current.origin || url.pathname !== current.pathname || url.search !== current.search || !url.hash) return false;
    const fragment = decodeURIComponent(url.hash.slice(1).split(':~:')[0]!);
    if (!fragment || fragment.toLowerCase() === 'top') return false;
    return !element.ownerDocument.getElementById(fragment)
      && !Array.from(element.ownerDocument.querySelectorAll('a[name]')).some(anchor => anchor.getAttribute('name') === fragment);
  } catch { return false; }
}

function missingReferences(element: Element): string[] {
  const missing: string[] = [];
  for (const attr of ['for', 'aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-details', 'aria-errormessage', 'aria-activedescendant']) {
    const value = element.getAttribute(attr)?.trim();
    if (!value) continue;
    const tokens = attr === 'for' && element.tagName === 'LABEL' ? [value] : value.split(/\s+/u);
    for (const token of tokens) if (!element.ownerDocument.getElementById(token)) missing.push(`${attr} → ${token}`);
  }
  return missing;
}

function developmentLink(element: Element): boolean {
  const href = element.getAttribute('href')?.trim() ?? '';
  if (/^file:/i.test(href)) return true;
  if (!/^(?:https?:)?\/\//i.test(href)) return false;
  try {
    const host = new URL(href, element.ownerDocument.baseURI).hostname.toLowerCase();
    const labels = host.split('.');
    const environmentLabel = (labels.length > 1 ? labels.slice(0, -1) : labels)
      .some(label => /(?:^|-)(?:dev|staging|preprod|preview|recette)(?:-|$)/u.test(label));
    return host === 'localhost' || host.endsWith('.localhost') || /^127\./u.test(host) || host === '[::1]'
      || /\.(?:test|local|invalid)$/u.test(host) || environmentLabel;
  } catch { return false; }
}

function overflow(element: Element, styleFor: StyleReader = readStyle, isExposed = exposed): boolean {
  if (!isExposed(element)) return false;
  const view = element.ownerDocument.defaultView!;
  const rect = element.getBoundingClientRect();
  const style = styleFor(element)!;
  if (rect.width <= 1 || rect.height <= 1 || style.opacity === '0' || style.clip !== 'auto' && style.clip !== '') return false;
  let left = rect.left, right = rect.right;
  for (let parent = element.parentElement; parent && parent !== element.ownerDocument.body; parent = parent.parentElement) {
    if (/(auto|scroll|hidden|clip)/u.test(styleFor(parent)!.overflowX)) {
      const bounds = parent.getBoundingClientRect(); left = Math.max(left, bounds.left); right = Math.min(right, bounds.right);
    }
  }
  return right > left && (left + view.scrollX < -1 || right + view.scrollX > (element.ownerDocument.documentElement.clientWidth || view.innerWidth) + 1);
}

function oversized(image: HTMLImageElement): boolean {
  const width = image.getBoundingClientRect().width * (image.ownerDocument.defaultView!.devicePixelRatio || 1);
  return image.complete && width > 0 && image.naturalWidth >= width * 3 && image.naturalWidth - width >= 600;
}
export interface InspectionOptions { sessionId: number; version: number; enabled: ReadonlySet<CheckId>; cancelled: () => boolean; yieldIfNeeded: () => Promise<boolean> }

/** Lecture locale uniquement : aucun clic, aucune requête ni soumission de formulaire. */
export async function inspectFrontEnd(document: Document, blocks: readonly TextBlock[], options: InspectionOptions): Promise<{ results: AuditResult[] }> {
  const results: AuditResult[] = [];
  if (options.cancelled()) return { results };
  const reads = createPageReadCache();
  const rendered = (element: Element) => !reads.excluded(element, 'image');
  const exposed = (element: Element) => rendered(element) && !element.closest('[aria-hidden="true"], [inert]');
  const originalYield = options.yieldIfNeeded;
  options = { ...options, yieldIfNeeded: async () => {
    const yielded = await originalYield();
    if (yielded) reads.clear();
    return yielded;
  } };
  const enabled = (...ids: CheckId[]) => ids.some(id => options.enabled.has(id));
  try {
    const add = (checkId: CheckId, element: Element, level: 'error' | 'review', detail: string, predicate: () => boolean, pageInfo = false, excerpt?: string) => {
      if (!options.enabled.has(checkId) || options.cancelled() || !predicate()) return;
      const captured = pageInfo ? null : fingerprint(element);
      results.push({ id: `qa-${idFor(element)}-${checkId}`, sessionId: options.sessionId, version: options.version,
        checkId, message: FRONTEND_CHECKS.find(check => check.id === checkId)!.label,
        target: { kind: 'inspection', element, validate: () => !isExtensionNode(element) && (captured === null || fingerprint(element) === captured) && predicate(), ...(pageInfo ? { pageInfo: true } : {}) },
        level, detail, excerpt: excerpt ?? (isField(element) ? `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ''}` : textWithoutFields(element).slice(0, 120)),
        language: null, order: 0, valid: true, ...(pageInfo ? { pageInfo: true } : {}) });
    };
    if (enabled('LINK_NAME_MISSING', 'BUTTON_NAME_MISSING', 'LINK_ANCHOR_MISSING', 'LINK_PLACEHOLDER', 'LINK_DEVELOPMENT')) for (const element of document.querySelectorAll('a[href],area[href],button,[role="button"],input[type="submit"],input[type="reset"],input[type="button"],input[type="image"]')) {
      if (options.cancelled()) break;
      if (!exposed(element)) continue;
      const link = element.matches('a[href],area[href]');
      add(link ? 'LINK_NAME_MISSING' : 'BUTTON_NAME_MISSING', element, 'error', 'Donnez à cet élément un libellé qui décrit son action, avec du texte visible ou un nom accessible.', () => exposed(element) && !name(element));
      if (link) {
        add('LINK_ANCHOR_MISSING', element, 'error', 'Vérifiez que le fragment du href correspond à un id ou à une ancre nommée dans ce document.', () => rendered(element) && brokenAnchor(element));
        add('LINK_PLACEHOLDER', element, 'review', 'Renseignez href pour une navigation. Si le contrôle déclenche une action, utilisez un bouton.', () => rendered(element) && /^\s*$/u.test(element.getAttribute('href') ?? ''));
        add('LINK_DEVELOPMENT', element, 'review', 'Vérifiez que cette URL de développement est bien la destination prévue en production.', () => rendered(element) && developmentLink(element));
      }
      await options.yieldIfNeeded();
    }
    if (enabled('REFERENCE_MISSING')) for (const element of document.querySelectorAll('[for],[aria-labelledby],[aria-describedby],[aria-controls],[aria-owns],[aria-details],[aria-errormessage],[aria-activedescendant]')) {
      if (options.cancelled()) break;
      if (rendered(element)) add('REFERENCE_MISSING', element, 'error', missingReferences(element).join(' · '), () => rendered(element) && missingReferences(element).length > 0);
      await options.yieldIfNeeded();
    }
    if (enabled('HEADING_EMPTY', 'HEADING_LEVEL_SKIP', 'HEADING_H1_MISSING')) {
      const visibleHeadings = headingsIn(document);
      for (const [index, element] of visibleHeadings.entries()) {
        if (options.cancelled()) break;
        const level = Number(element.tagName.slice(1));
        add('HEADING_EMPTY', element, 'error', 'Ajoutez un libellé qui décrit le contenu de cette section.', () => rendered(element) && !name(element));
        if (index > 0 && level > Number(visibleHeadings[index - 1]!.tagName.slice(1)) + 1) add('HEADING_LEVEL_SKIP', element, 'review', 'Comparez ce titre au titre précédent. Le niveau HTML doit refléter l’imbrication des sections.', () => {
          const current = headingsIn(document), at = current.indexOf(element);
          return at > 0 && Number(element.tagName.slice(1)) > Number(current[at - 1]!.tagName.slice(1)) + 1;
        });
        await options.yieldIfNeeded();
      }
      add('HEADING_H1_MISSING', document.documentElement, 'review', 'Vérifiez si le titre principal de cette page devrait être balisé avec h1.', () => !headingsIn(document).some(element => element.tagName === 'H1'), true, 'Document');

    }
    if (enabled('LABEL_INVALID', 'FIELD_NAME_MISSING', 'FIELD_PLACEHOLDER_ONLY', 'FIELD_ERROR_UNASSOCIATED')) for (const element of document.querySelectorAll(`${fieldSelector},label`)) {
      if (options.cancelled()) break;
      if (!exposed(element)) continue;
      if (element.tagName === 'LABEL') {
        const valid = () => {
          const htmlFor = element.getAttribute('for');
          return htmlFor !== null ? labelable(document.getElementById(htmlFor)) : Array.from(element.querySelectorAll('button,input,meter,output,progress,select,textarea')).some(labelable);
        };
        add('LABEL_INVALID', element, 'error', 'Faites correspondre le for du label à l’id du champ, ou placez le champ dans le label.', () => rendered(element) && !valid());
      } else if (isField(element)) {
        const placeholderOnly = () => !!element.getAttribute('placeholder')?.trim() && !name(element);
        add('FIELD_NAME_MISSING', element, 'error', 'Associez un label au champ ou référencez son libellé avec aria-labelledby.', () => exposed(element) && !name(element) && !placeholderOnly());
        add('FIELD_PLACEHOLDER_ONLY', element, 'error', 'Ajoutez un label qui reste visible pendant la saisie.', () => exposed(element) && placeholderOnly());
        add('FIELD_ERROR_UNASSOCIATED', element, 'review', 'Vérifiez que le message du champ est relié par aria-describedby ou aria-errormessage, ou annoncé par le formulaire.', () => {
          if (!exposed(element) || element.getAttribute('aria-invalid') !== 'true') return false;
          const refs = `${element.getAttribute('aria-errormessage') ?? ''} ${element.getAttribute('aria-describedby') ?? ''}`.trim().split(/\s+/u);
          return !refs.some(id => clean(document.getElementById(id)?.textContent ?? ''))
            && !clean(element.closest('form')?.querySelector('[role="alert"]')?.textContent ?? '');
        });
      }
      await options.yieldIfNeeded();
    }
    if (options.enabled.has('RESPONSIVE_OVERFLOW')) {
      const marked = new Set<Element>();
      for (const element of document.body?.querySelectorAll('*') ?? []) {
        if (options.cancelled()) break;
        if (!element.closest('[data-web-audit-root]') && overflow(element, reads.style, exposed)) {
          let ancestor = element.parentElement;
          while (ancestor && !marked.has(ancestor)) ancestor = ancestor.parentElement;
          if (!ancestor) {
            add('RESPONSIVE_OVERFLOW', element, 'review', 'Inspectez la largeur de cet élément et de son conteneur à cette taille d’écran. Le défilement peut être voulu pour un tableau ou un carrousel.', () => overflow(element, reads.style, exposed));
            marked.add(element);
          }
        }
        await options.yieldIfNeeded();
      }
    }
    if (enabled('IMG_BROKEN', 'IMG_OVERSIZED')) for (const image of document.querySelectorAll('img')) {
      if (options.cancelled()) break;
      if (!rendered(image)) continue;
      add('IMG_BROKEN', image, 'error', 'Vérifiez src, srcset et la réponse réseau de l’image.', () => rendered(image) && image.complete && (!image.getAttribute('src') && !image.getAttribute('srcset') || image.naturalWidth === 0), false, 'Image');
      add('IMG_OVERSIZED', image, 'review', 'L’image chargée est au moins trois fois plus large que nécessaire à cette densité de pixels, avec au moins 600 px d’écart. Vérifiez srcset et sizes.', () => rendered(image) && oversized(image), false, 'Image');
      await options.yieldIfNeeded();
    }
    if (options.enabled.has('CONTENT_PLACEHOLDER')) for (const block of blocks) {
      if (options.cancelled()) break;
      const match = /\b(?:lorem\s+ipsum|TODO|FIXME|TBD)\b|texte\s+(?:à|a)\s+remplacer|contenu\s+provisoire/iu.exec(block.text);
      if (match) results.push({ id: `qa-content-${block.id}`, sessionId: options.sessionId, version: options.version,
        checkId: 'CONTENT_PLACEHOLDER', message: 'Texte provisoire', level: 'review', detail: 'Vérifiez que ce texte doit apparaître dans la version publiée.',
        target: { kind: 'text', block, start: match.index, end: match.index + match[0].length, anchor: match.index },
        language: null, excerpt: clean(block.text).slice(0, 140), order: 0, valid: true });
      await options.yieldIfNeeded();
    }
    const root = document.documentElement;
    add('PAGE_TITLE_MISSING', root, 'error', 'Renseignez title dans le head avec un titre propre à cette page.', () => !document.title.trim(), true, '<title>');
    add('PAGE_LANG_MISSING', root, 'error', 'Déclarez la langue principale sur html, par exemple lang="fr".', () => !root.hasAttribute('lang'), true, '<html>');
    add('PAGE_LANG_INVALID', root, 'error', 'Utilisez une balise de langue valide, par exemple fr-CA pour le français canadien.', () => {
      if (!root.hasAttribute('lang')) return false;
      try { new Intl.Locale(root.getAttribute('lang')!.trim()); return false; } catch { return true; }
    }, true, '<html lang>');
    add('PAGE_NOINDEX', root, 'review', 'La balise meta demande aux robots d’exclure la page de l’index. Vérifiez si cette consigne de préproduction doit rester en ligne.', () => Array.from(document.querySelectorAll('meta[name]')).some(meta =>
      /^(?:robots|googlebot|bingbot)$/iu.test(meta.getAttribute('name') ?? '') && /(?:^|[\s,])(?:noindex|none)(?=$|[\s,])/iu.test(meta.getAttribute('content') ?? '')), true, '<meta name="robots">');
    await inspectCq(document, add, options);
    await inspectAccessibility(document, add, options);
    return { results };
  } finally {
    // Les prédicats conservés dans les résultats relisent ensuite la page courante.
    reads.release();
  }
}
