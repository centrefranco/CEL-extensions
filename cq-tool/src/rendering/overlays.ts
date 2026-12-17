import { isErrorFinding } from '../core/registry';
import type { AuditResult } from '../core/types';
import { ROOT_ATTRIBUTE } from '../page/exclusions';
import { createTargetValidator } from '../page/targets';
import { elementClientRects } from '../page/element-rects';
import { TextHighlights } from './text-highlights';
import { clippedRect } from './geometry';
import { FindingTooltip } from './finding-tooltip';
import styles from './marks.css?inline';

export class Marks {
  private readonly tooltip: FindingTooltip;
  private readonly host: HTMLElement;
  private readonly layer: HTMLElement;
  private readonly text: TextHighlights;
  private results: readonly AuditResult[] = [];
  private selected: string | null = null;
  private frame = 0;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly geometry = () => {
    if (!this.frame) this.frame = this.document.defaultView!.requestAnimationFrame(() => { this.frame = 0; this.draw(); });
  };

  private readonly viewportChanged = () => {
    this.tooltip.dismiss();
    this.geometry();
  };

  constructor(private readonly document: Document, panel?: HTMLElement) {
    this.text = new TextHighlights(document);
    this.tooltip = new FindingTooltip(document, panel);
    this.host = document.createElement('div');
    this.host.setAttribute(ROOT_ATTRIBUTE, '');
    this.host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483645!important;';
    const shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = styles;
    this.layer = document.createElement('div');
    this.layer.setAttribute('aria-hidden', 'true');
    shadow.append(style, this.layer, this.tooltip.element);
    document.documentElement.append(this.host);
    const view = document.defaultView!;
    view.addEventListener('scroll', this.viewportChanged, { capture: true, passive: true });
    view.addEventListener('resize', this.viewportChanged, { passive: true });
    document.addEventListener('load', this.geometry, true);
    this.resizeObserver = view.ResizeObserver ? new view.ResizeObserver(this.geometry) : null;
  }

  update(results: readonly AuditResult[], selected: string | null = this.selected): void {
    this.results = results;
    this.selected = selected;
    this.resizeObserver?.disconnect();
    for (const result of results) {
      if (result.target.kind === 'element') this.resizeObserver?.observe(result.target.element);
      if (result.target.kind === 'inspection' && !result.target.pageInfo) this.resizeObserver?.observe(result.target.element);
      if (result.target.kind === 'elements') result.target.elements.forEach(element => this.resizeObserver?.observe(element));
    }
    this.text.update(results, selected);
    this.tooltip.update(results, this.text.ranges);
    this.geometry();
  }

  private draw(): void {
    const view = this.document.defaultView!;
    const marks: HTMLElement[] = [];
    const boxes = new Map<string, HTMLElement>();
    const validate = createTargetValidator();
    for (const result of this.results) {
      // Les textes sont déjà rendus par CSS Highlights : ne pas relire leur DOM au scroll.
      if (result.target.kind === 'frame' || (result.target.kind === 'text' && this.text.supported)) continue;
      if (!result.valid || !validate(result.target)) continue;
      if (result.target.kind === 'inspection' && result.target.pageInfo) continue;
      let rects: DOMRect[] = [];
      let element: Element | null = null;
      if (result.target.kind === 'element' || result.target.kind === 'inspection') {
        element = result.target.element;
        rects = elementClientRects(element);
      } else if (result.target.kind === 'text' && !this.text.supported) {
        const range = this.text.ranges.get(result);
        if (range) rects = Array.from(range.getClientRects());
        element = result.target.block.root;
      }
      const elements = result.target.kind === 'elements' ? result.target.elements : element ? [element] : [];
      for (const [index, current] of elements.entries()) {
        element = current;
        if (result.target.kind === 'elements') rects = Array.from(element.getClientRects());
        for (const rect of rects) {
          const clipped = clippedRect(rect, element, view);
          if (!clipped) continue;
          const mark = this.document.createElement('div');
          mark.className = `mark${result.target.kind === 'elements' ? ' structure' : ''}${result.id === this.selected ? ' selected' : ''}`;
          if (result.target.kind === 'text') mark.classList.add('text');
          if (isErrorFinding(result)) mark.classList.add('error');
          mark.dataset.auditMark = result.id;
          mark.style.cssText = `left:${clipped.left}px;top:${clipped.top}px;width:${clipped.width}px;height:${clipped.height}px;`;
          if (result.target.kind === 'elements') {
            mark.dataset.auditListPart = String(index + 1);
            const label = this.document.createElement('span');
            label.className = 'list-label'; label.textContent = `Liste ${index + 1}`;
            mark.append(label);
          }
          if (result.target.kind !== 'elements') {
            const key = [clipped.left, clipped.top, clipped.width, clipped.height, result.target.kind === 'text'].join('/');
            const previous = boxes.get(key);
            if (previous) {
              if (previous.classList.contains('selected')
                || !mark.classList.contains('selected') && (previous.classList.contains('error') || !mark.classList.contains('error'))) continue;
              marks.splice(marks.indexOf(previous), 1);
            }
            boxes.set(key, mark);
          }
          marks.push(mark);
        }
      }
    }
    this.layer.replaceChildren(...marks);
  }

  clear(): void { this.results = []; this.selected = null; this.text.clear(); this.tooltip.clear(); this.layer.replaceChildren(); this.resizeObserver?.disconnect(); }
  destroy(): void {
    const view = this.document.defaultView!;
    view.cancelAnimationFrame(this.frame);
    view.removeEventListener('scroll', this.viewportChanged, true);
    view.removeEventListener('resize', this.viewportChanged);
    this.document.removeEventListener('load', this.geometry, true);
    this.clear();
    this.text.destroy();
    this.host.remove();
  }
}
