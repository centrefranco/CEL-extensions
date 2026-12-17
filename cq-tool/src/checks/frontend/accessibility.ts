import { computeAccessibleName } from 'dom-accessibility-api';
import type { CheckId } from '../../core/types';
import { FOCUS_CANDIDATES, focusRendered, isTabCandidate, tabIndexOf, tabOrder } from '../../page/focus';
import { contrastFinding } from './contrast';
import { createPageReadCache } from '../../page/exclusions';
import { elementClientRects } from '../../page/element-rects';

export type AddInspection = (id: CheckId, element: Element, level: 'error' | 'review', detail: string, predicate: () => boolean, pageInfo?: boolean, excerpt?: string) => void;
const exposed = (element: Element) => focusRendered(element) && !element.closest('[aria-hidden="true"]');
const CUSTOM = '[role="button"],[role="link"],[role="checkbox"],[role="radio"],[role="switch"],[role="slider"],[role="spinbutton"],[role="tab"],[role="menuitem"],[role="option"]';
function unreachable(element: Element): boolean {
  if (!exposed(element) || element.matches(':disabled,[aria-disabled="true"]') || isTabCandidate(element)) return false;
  // Les widgets composites peuvent gérer les flèches et un tabindex mobile.
  const composite = element.closest('[role="toolbar"],[role="tablist"],[role="menu"],[role="menubar"],[role="listbox"],[role="tree"],[role="grid"],[role="radiogroup"]');
  if (composite && (isTabCandidate(composite) || Array.from(composite.querySelectorAll(FOCUS_CANDIDATES)).some(isTabCandidate))) return false;
  return true;
}
function tableIssue(table: Element): boolean {
  if (!exposed(table) || table.matches('[role="presentation"],[role="none"]')) return false;
  const cells = Array.from(table.querySelectorAll('td,th')).filter(cell => cell.closest('table') === table && focusRendered(cell));
  if (!cells.some(cell => cell.tagName === 'TD')) return false;
  const headers = cells.filter(cell => cell.tagName === 'TH');
  if (!headers.length) return true;
  return cells.some(cell => {
    const refs = cell.getAttribute('headers')?.trim();
    if (refs && refs.split(/\s+/u).some(id => !headers.includes(table.ownerDocument.getElementById(id)!))) return true;
    const scope = cell.getAttribute('scope');
    return cell.tagName === 'TH' && scope !== null && !['row', 'col', 'rowgroup', 'colgroup'].includes(scope.toLowerCase());
  });
}
function zoomRestricted(document: Document): boolean {
  return Array.from(document.querySelectorAll('meta[name]')).filter(meta => meta.getAttribute('name')?.toLowerCase() === 'viewport').some(meta => {
    const properties = new Map((meta.getAttribute('content') ?? '').split(/[,;]/u).map(pair => pair.trim().toLowerCase().split(/\s*=\s*/u)) as [string, string][]);
    const user = properties.get('user-scalable'), max = properties.get('maximum-scale');
    return user === 'no' || user === '0' || max !== undefined && Number.isFinite(Number(max)) && Number(max) > 0 && Number(max) < 2;
  });
}

function smallTarget(element: Element): boolean {
  if (!exposed(element) || element.matches(':disabled,[aria-disabled="true"]')) return false;
  // Les liens dans le texte courant restent exclus de ce contrôle de dimensions.
  if (element.tagName === 'A' && /^(?:inline|inline flow)$/u.test(element.ownerDocument.defaultView!.getComputedStyle(element).display)
    && element.closest('p,li,dd,dt,figcaption')) return false;
  const boxes = elementClientRects(element);
  const box = boxes.length === 1 ? boxes[0]! : element.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && (box.width < 24 || box.height < 24);
}

interface Options { enabled: ReadonlySet<CheckId>; cancelled: () => boolean; yieldIfNeeded: () => Promise<boolean> }
export async function inspectAccessibility(document: Document, add: AddInspection, options: Options): Promise<void> {
  // Cache renouvelé après chaque pause; les prédicats de revalidation relisent toujours les styles.
  const reads = createPageReadCache();
  const styleFor = (element: Element) => reads.style(element)!;
  const yieldIfNeeded = async () => {
    if (await options.yieldIfNeeded()) reads.clear();
  };
  try {
    if (options.enabled.has('KEYBOARD_TABINDEX_POSITIVE') || options.enabled.has('ARIA_HIDDEN_FOCUS')) {
      for (const element of tabOrder(document)) {
        if (options.cancelled()) return;
        add('KEYBOARD_TABINDEX_POSITIVE', element, 'review', 'Parcourez la page avec Tab. Les tabindex positifs passent avant les contrôles dans l’ordre du DOM.', () => isTabCandidate(element) && tabIndexOf(element) > 0);
        add('ARIA_HIDDEN_FOCUS', element, 'review', 'Appuyez sur Tab pour vérifier si le focus entre dans cette zone masquée aux technologies d’assistance.', () => isTabCandidate(element) && !!element.closest('[aria-hidden="true"]'));
        await yieldIfNeeded();
      }
    }
    if (options.enabled.has('KEYBOARD_CONTROL_UNREACHABLE')) for (const element of document.querySelectorAll(CUSTOM)) {
      if (options.cancelled()) return;
      add('KEYBOARD_CONTROL_UNREACHABLE', element, 'review', 'Testez l’accès et l’activation au clavier, y compris les flèches si le composant gère le focus par script.', () => unreachable(element));
      await yieldIfNeeded();
    }
    if (options.enabled.has('IFRAME_NAME_MISSING')) for (const frame of document.querySelectorAll('iframe')) {
      if (options.cancelled()) return;
      add('IFRAME_NAME_MISSING', frame, 'error', 'Nommez le contenu intégré, par exemple avec title="Carte de localisation".', () => exposed(frame)
        && !computeAccessibleName(frame).trim() && !frame.getAttribute('title')?.trim(), false, 'iframe');
      await yieldIfNeeded();
    }
    if (options.enabled.has('TABLE_HEADERS')) for (const table of document.querySelectorAll('table')) {
      if (options.cancelled()) return;
      add('TABLE_HEADERS', table, 'review', 'Vérifiez les cellules th, leurs attributs scope et les références headers des cellules de données.', () => tableIssue(table), false, 'Tableau');
      await yieldIfNeeded();
    }
    if (options.enabled.has('TEXT_CONTRAST') || options.enabled.has('TEXT_CONTRAST_REVIEW')) for (const element of document.body ? [document.body, ...document.body.querySelectorAll('*')] : []) {
      if (options.cancelled()) return;
      // Ne pas lire les valeurs de champs ou le contenu éditable.
      const finding = contrastFinding(element, styleFor, reads.excluded);
      if (finding) add(finding.kind === 'low' ? 'TEXT_CONTRAST' : 'TEXT_CONTRAST_REVIEW', element, finding.kind === 'low' ? 'error' : 'review', finding.detail,
        () => exposed(element) && contrastFinding(element)?.detail === finding.detail);
      await yieldIfNeeded();
    }
    if (options.enabled.has('TARGET_SIZE')) for (const element of document.querySelectorAll('a[href],button,input:not([type="hidden"]),select,textarea,[role="button"],[role="link"]')) {
      if (options.cancelled()) return;
      add('TARGET_SIZE', element, 'review', 'Mesurez l’espace autour de cette cible. Une dimension inférieure à 24 px CSS peut convenir si les cibles voisines sont suffisamment éloignées.', () => smallTarget(element));
      await yieldIfNeeded();
    }
    add('PAGE_ZOOM_RESTRICTED', document.documentElement, 'review', 'Vérifiez user-scalable et maximum-scale dans la balise viewport, puis essayez de zoomer à 200 %.', () => zoomRestricted(document), true, '<meta name="viewport">');
  } finally {
    reads.release();
  }
}
