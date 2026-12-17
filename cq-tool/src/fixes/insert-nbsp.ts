import type { AuditResult } from '../core/types';
import { TEXT_CHECKS } from '../core/registry';
import { languageAt } from '../page/collect-text';
import { isTargetValid } from '../page/targets';

export interface TextPatch { node: Text; parent: Element; before: string; after: string }
export interface PreparedFix { root: Element; beforeContext: string; patches: TextPatch[]; validate: () => boolean }

/** Prépare uniquement les séparateurs sources, sans supprimer les balises entre nœuds. */
export function prepareNbsp(result: AuditResult): PreparedFix | null {
  if (!result.valid || result.fixId !== 'insert-nbsp' || !result.checkId.startsWith('FR_NBSP_') || result.target.kind !== 'text' || !isTargetValid(result.target)) return null;
  const { block, start, end, anchor } = result.target;
  const check = TEXT_CHECKS.find(item => item.id === result.checkId);
  if (!check?.detect({ text: block.text, languageAt: offset => languageAt(block, offset) })
    .some(item => item.start === start && item.end === end && item.anchor === anchor)) return null;
  const edits = new Map<Text, Array<{ start: number; end: number; replacement: string }>>();
  const add = (node: Text, from: number, to: number, replacement: string) => {
    const list = edits.get(node) ?? [];
    list.push({ start: from, end: to, replacement });
    edits.set(node, list);
  };
  if (start === end) {
    const segment = block.segments.find(item => start >= item.start && start < item.end)
      ?? [...block.segments].reverse().find(item => start === item.end);
    if (!segment) return null;
    const offset = segment.sourceStart + start - segment.start;
    add(segment.node, offset, offset, '\u00a0');
  } else {
    let covered = 0;
    for (const segment of block.segments) {
      const from = Math.max(start, segment.start), to = Math.min(end, segment.end);
      if (from >= to) continue;
      add(segment.node, segment.sourceStart + from - segment.start, segment.sourceStart + to - segment.start, covered === 0 ? '\u00a0' : '');
      covered += to - from;
    }
    if (covered !== end - start) return null;
  }
  const patches: TextPatch[] = [];
  for (const [node, changes] of edits) {
    if (!node.parentElement) return null;
    let after = node.data;
    for (const edit of changes.sort((a, b) => b.start - a.start)) after = after.slice(0, edit.start) + edit.replacement + after.slice(edit.end);
    patches.push({ node, parent: node.parentElement, before: node.data, after });
  }
  return { root: block.root, beforeContext: block.context, patches, validate: () => result.valid && isTargetValid(result.target) };
}
