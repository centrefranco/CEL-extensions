import type { AuditResult } from '../core/types';
import { createTargetValidator, rangeForTarget } from '../page/targets';
import { ROOT_ATTRIBUTE } from '../page/exclusions';

export class TextHighlights {
  readonly supported: boolean;
  readonly ranges = new Map<AuditResult, Range>();
  private readonly permanent = `web-audit-${Math.random().toString(36).slice(2)}`;
  private readonly selected = `${this.permanent}-selected`;
  private readonly style: HTMLStyleElement;

  constructor(private readonly document: Document) {
    const view = document.defaultView;
    this.supported = !!(view?.CSS?.highlights && view.Highlight);
    this.style = document.createElement('style');
    this.style.setAttribute(ROOT_ATTRIBUTE, '');
    this.style.textContent = `
      ::highlight(${this.permanent}) {
        background-color: #efb6534d; text-decoration: underline solid #b66a00 3px;
      }
      ::highlight(${this.selected}) {
        background-color: #48c7a94d; text-decoration: underline solid #00776a 3px;
      }
      @media (forced-colors: active) {
        ::highlight(${this.permanent}) { text-decoration-color: CanvasText; }
        ::highlight(${this.selected}) { background-color: Highlight; color: HighlightText; }
      }
    `;
    document.documentElement.append(this.style);
  }

  update(results: readonly AuditResult[], selectedId: string | null): void {
    this.ranges.clear();
    const view = this.document.defaultView!;
    const selected: Range[] = [];
    const validate = createTargetValidator();
    for (const result of results) {
      if (!result.valid || result.target.kind !== 'text') continue;
      // Inclure le signe porteur rend une espace survolable, même en fin de ligne.
      const { start, end, anchor } = result.target;
      const range = rangeForTarget({
        ...result.target, start: Math.min(start, anchor), end: Math.max(end, anchor + 1),
      }, validate);
      if (!range) continue;
      this.ranges.set(result, range);
      if (result.id === selectedId) selected.push(range);
    }
    if (this.supported) {
      view.CSS.highlights.set(this.permanent, new view.Highlight(...this.ranges.values()));
      view.CSS.highlights.set(this.selected, new view.Highlight(...selected));
    }
  }

  clear(): void {
    this.ranges.clear();
    const highlights = this.document.defaultView?.CSS?.highlights;
    highlights?.delete(this.permanent);
    highlights?.delete(this.selected);
  }

  destroy(): void { this.clear(); this.style.remove(); }
}
