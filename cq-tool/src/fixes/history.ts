import type { PreparedFix } from './insert-nbsp';
import { applyFix } from './apply';
import { isExcluded } from '../page/exclusions';

interface Entry { id: string; fix: PreparedFix; afterContext: string }

/** Historique borné, uniquement en mémoire dans la session de ce document. */
export class CorrectionHistory {
  private entries: Entry[] = [];

  apply(fix: PreparedFix): string | null {
    if (!applyFix(fix)) return null;
    const id = crypto.randomUUID();
    this.entries.push({ id, fix, afterContext: fix.root.textContent ?? '' });
    if (this.entries.length > 50) this.entries.shift();
    return id;
  }

  undo(id: string): boolean {
    const entry = this.entries.at(-1);
    if (!entry || entry.id !== id) return false;
    this.entries.pop();
    const { fix } = entry;
    if (!fix.root.isConnected || fix.root.textContent !== entry.afterContext || fix.patches.some(patch =>
      !patch.node.isConnected || patch.node.parentElement !== patch.parent || !fix.root.contains(patch.node)
      || patch.node.data !== patch.after || isExcluded(patch.parent))) return false;
    for (const patch of fix.patches) patch.node.data = patch.before;
    return true;
  }

  clear(): void { this.entries = []; }
}
