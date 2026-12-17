import type { Target } from '../core/types';
import { isTargetValid, rangeForTarget } from '../page/targets';

/** Résout de nouveau la cible avant de toucher au défilement. */
export async function navigateTo(target: Target, cancelled: () => boolean, part = 0): Promise<boolean> {
  if (!isTargetValid(target)) return false;
  if (target.kind === 'frame') return false;
  if (target.kind === 'inspection' && target.pageInfo) {
    target.element.ownerDocument.defaultView!.scrollTo({ top: 0, behavior: 'instant' });
    return !cancelled();
  }
  const element = target.kind === 'text'
    ? rangeForTarget(target)?.startContainer.parentElement
    : target.kind === 'element' || target.kind === 'inspection' ? target.element : target.elements[part];
  if (!element) return false;
  const view = element.ownerDocument.defaultView!;
  element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
  // Deux images donnent au navigateur le temps de poser les conteneurs imbriqués.
  await new Promise<void>(resolve => view.requestAnimationFrame(() => view.requestAnimationFrame(() => resolve())));
  if (cancelled() || !isTargetValid(target)) return false;
  const rect = target.kind === 'text' ? rangeForTarget(target)?.getBoundingClientRect() : element.getBoundingClientRect();
  if (!rect || rect.width + rect.height === 0) return false;
  // Une petite marge évite les éléments fixes situés tout en haut.
  if (rect.top < 80) view.scrollBy({ top: rect.top - 80, behavior: 'instant' });
  return !cancelled();
}
