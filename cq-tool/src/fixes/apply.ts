import type { PreparedFix } from './insert-nbsp';
import { isExcluded } from '../page/exclusions';

/** Toutes les préconditions sont contrôlées avant la première écriture, dans le même tour JS. */
export function applyFix(fix: PreparedFix): boolean {
  if (!fix.validate() || !fix.root.isConnected || fix.root.textContent !== fix.beforeContext || fix.patches.length === 0
    || fix.patches.some(patch => !patch.node.isConnected || patch.node.parentElement !== patch.parent
      || !fix.root.contains(patch.node) || patch.node.data !== patch.before || isExcluded(patch.parent))) return false;
  for (const patch of fix.patches) patch.node.data = patch.after;
  return true;
}
