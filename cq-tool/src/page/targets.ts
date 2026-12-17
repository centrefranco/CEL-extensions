import type { Target, TextBlock } from '../core/types';
import { resolveLanguage } from './language';
import { createPageReadCache, isExcluded } from './exclusions';
import { isConsecutiveListPair } from '../checks/structure/consecutive-ul';

/** Ne réutilise pas une plage si le texte ou ses positions sources ont changé. */
export function isBlockValid(block: TextBlock, excluded = isExcluded): boolean {
  if (!block.root.isConnected || block.root.textContent !== block.context) return false;
  return block.segments.every((segment, index) => {
    const language = resolveLanguage(segment.node);
    const previous = block.segments[index - 1];
    return segment.node.isConnected
      && block.root.contains(segment.node)
      && !excluded(segment.node.parentElement!)
      && language.tag === segment.language.tag && language.usedFallback === segment.language.usedFallback
      && (!previous || previous.node === segment.node || !!(previous.node.compareDocumentPosition(segment.node) & Node.DOCUMENT_POSITION_FOLLOWING))
      && segment.node.data.slice(segment.sourceStart, segment.sourceEnd) === block.text.slice(segment.start, segment.end);
  });
}

export function isTargetValid(target: Target): boolean {
  if (target.kind === 'frame') return true; // La session du cadre valide sa cible lors de la commande de sélection.
  if (target.kind === 'inspection') return target.element.isConnected && target.validate();
  if (target.kind === 'text') return isBlockValid(target.block);
  if (target.kind === 'elements') return isConsecutiveListPair(target.elements);
  return target.element.isConnected && !isExcluded(target.element, 'image') && target.element.getAttribute('alt') === target.expectedAlt;
}

/** Cache limité à un passage synchrone : plusieurs résultats partagent souvent un bloc. */
export function createTargetValidator(): (target: Target) => boolean {
  const blocks = new WeakMap<TextBlock, boolean>();
  const reads = createPageReadCache();
  return target => {
    if (target.kind !== 'text') return isTargetValid(target);
    let valid = blocks.get(target.block);
    if (valid === undefined) {
      valid = isBlockValid(target.block, reads.excluded);
      blocks.set(target.block, valid);
    }
    return valid;
  };
}

/** Une espace absente est localisée sur son signe ou mot porteur. */
export function rangeForTarget(target: Extract<Target, { kind: 'text' }>, validate = isTargetValid): Range | null {
  if (!validate(target)) return null;
  const { block } = target;
  const start = target.start === target.end ? target.anchor : target.start;
  const end = target.start === target.end ? target.anchor + 1 : target.end;
  if (start < 0 || end <= start || end > block.text.length) return null;
  const first = block.segments.find(segment => start >= segment.start && start < segment.end);
  const last = block.segments.find(segment => end > segment.start && end <= segment.end);
  if (!first || !last) return null;
  const range = first.node.ownerDocument.createRange();
  range.setStart(first.node, first.sourceStart + start - first.start);
  range.setEnd(last.node, last.sourceStart + end - last.start);
  return range;
}
