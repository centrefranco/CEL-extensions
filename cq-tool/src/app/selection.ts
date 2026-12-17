import type { AuditResult, Target } from '../core/types';
import { isTargetValid, rangeForTarget } from '../page/targets';
import { navigateTo } from '../rendering/navigation';
import type { Marks } from '../rendering/overlays';
import type { AuditUI } from '../ui/mount';

const EMPHASIS_MS = 2500;

interface SelectionOptions {
  isActive: () => boolean;
  autoScan: () => boolean;
  results: () => AuditResult[];
  notice: (message: string | null) => void;
  changed: () => void;
  publish: () => void;
  updateUI: () => void;
  clearFrames: () => void | Promise<void>;
  selectFrame: (target: Extract<Target, { kind: 'frame' }>, part: number) => Promise<boolean>;
}

/** La sélection possède ses propres annulations et sa durée de mise en évidence. */
export class ResultSelection {
  private emphasis: ReturnType<typeof setTimeout> | undefined;
  private selection = 0;
  selectedId: string | null = null;

  constructor(private readonly ui: AuditUI | null, private readonly marks: Marks, private readonly options: SelectionOptions) {}

  cancel(): void {
    this.selection++;
    clearTimeout(this.emphasis);
    this.emphasis = undefined;
    this.selectedId = null;
  }

  async select(id: string, part = 0): Promise<void> {
    this.cancel();
    this.options.notice(null);
    const token = this.selection;
    await this.options.clearFrames();
    if (this.selection !== token || !this.options.isActive()) return;
    this.options.updateUI();
    const result = this.options.results().find(item => item.id === id);
    if (!result || !isTargetValid(result.target)) {
      if (result) {
        if (this.options.autoScan()) { result.valid = false; this.options.changed(); }
        else {
          this.options.notice('Cette cible a changé. Réanalysez la page pour la localiser.');
          this.options.publish();
        }
      }
      return;
    }
    if (result.target.kind === 'frame') {
      if (!result.pageInfo) this.ui?.revealTarget();
      const arrived = await this.options.selectFrame(result.target, part);
      if (this.selection !== token || !this.options.isActive()) return;
      if (!arrived) {
        this.options.notice('La cible de cette iframe n’est plus disponible. Réanalysez la page.');
        this.options.publish();
      } else if (result.pageInfo) {
        this.options.notice(result.detail ?? 'Cette information concerne le document intégré.');
        this.options.publish();
      }
      return;
    }
    this.marks.update(this.options.results(), null);
    const arrived = await navigateTo(result.target, () => this.selection !== token || !this.options.isActive(), part);
    if (this.selection !== token || !this.options.isActive()) return;
    if (!arrived || !isTargetValid(result.target)) {
      this.options.notice(this.options.autoScan()
        ? 'La cible n’est pas encore localisable à l’écran. Le suivi reste actif.'
        : 'La cible n’est pas encore localisable à l’écran.');
      this.options.publish();
      return;
    }
    const panel = this.ui?.panel;
    const targetRect = result.target.kind === 'inspection' && result.target.pageInfo ? null : result.target.kind === 'text' ? rangeForTarget(result.target)?.getBoundingClientRect()
      : result.target.kind === 'element' || result.target.kind === 'inspection' ? result.target.element.getBoundingClientRect() : result.target.elements[part]?.getBoundingClientRect();
    if (panel && !panel.hidden && targetRect) {
      const panelRect = panel.getBoundingClientRect();
      if (targetRect.right > panelRect.left && targetRect.left < panelRect.right && targetRect.bottom > panelRect.top && targetRect.top < panelRect.bottom) this.ui?.revealTarget();
    }
    this.selectedId = id;
    this.marks.update(this.options.results(), id);
    if (result.target.kind === 'inspection' && result.target.pageInfo) {
      this.options.notice(result.detail ?? 'Cette information concerne le document.');
      this.options.updateUI();
    }
    this.emphasis = setTimeout(() => {
      if (this.selection !== token) return;
      this.selectedId = null;
      this.marks.update(this.options.results(), null);
    }, EMPHASIS_MS);
  }
}
