import type { CheckMetadata } from '../../core/types';
import { isExcluded } from '../../page/exclusions';

export const consecutiveUl: CheckMetadata = {
  id: 'STRUCT_CONSECUTIVE_UL', family: 'structure', label: 'Deux listes à puces consécutives', custom: false, target: 'elements',
};
export const consecutiveOl: CheckMetadata = {
  id: 'STRUCT_CONSECUTIVE_OL', family: 'structure', label: 'Deux listes numérotées consécutives', custom: false, target: 'elements',
};

export function listExcerpt(list: Element): string {
  return Array.from(list.children).filter(child => child.tagName === 'LI' && !isExcluded(child))
    .map(child => (child.textContent ?? '').replace(/\s+/gu, ' ').trim()).join(' · ').slice(0, 70);
}

/** Seuls les espaces et commentaires sont ignorés entre deux listes sœurs. */
export function isConsecutiveListPair(elements: readonly Element[]): boolean {
  const [first, second] = elements;
  if (elements.length !== 2 || !first || !second || !['UL', 'OL'].includes(first.tagName) || second.tagName !== first.tagName
    || !first.isConnected || !second.isConnected || !first.parentElement || first.parentElement !== second.parentElement
    || isExcluded(first) || isExcluded(second)) return false;
  let next: ChildNode | null = first.nextSibling;
  while (next && (next.nodeType === 8 || (next.nodeType === 3 && !next.textContent?.trim()))) next = next.nextSibling;
  return next === second;
}
