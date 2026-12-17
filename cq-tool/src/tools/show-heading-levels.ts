import { isExcluded, ROOT_ATTRIBUTE } from '../page/exclusions';
import { observePage } from '../page/observe';
import { clippedRect } from '../rendering/geometry';

const HEADINGS = 'h1,h2,h3,h4,h5,h6';

/** Repères visuels indépendants des diagnostics, sans modifier les titres du site. */
export class ShowHeadingLevels {
  private host: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private headings: Element[] = [];
  private frame = 0;
  private recollect = false;
  private stopObserving: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(private readonly document: Document, private readonly framesChanged: () => void = () => {}) {}

  private readonly geometry = () => this.schedule(false);
  private readonly refresh = () => this.schedule(true);

  private schedule(recollect: boolean): void {
    if (!this.host) return;
    this.recollect ||= recollect;
    this.frame ||= this.document.defaultView!.requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.host) return;
      if (this.recollect) {
        this.recollect = false;
        this.headings = Array.from(this.document.querySelectorAll(HEADINGS));
        this.resizeObserver?.disconnect();
        this.headings.forEach(heading => this.resizeObserver?.observe(heading));
      }
      this.draw();
    });
  }

  setEnabled(enabled: boolean): void {
    if (!enabled) { this.clear(); return; }
    if (this.host) return;
    const view = this.document.defaultView!;
    this.host = this.document.createElement('div');
    this.host.setAttribute(ROOT_ATTRIBUTE, '');
    this.host.dataset.auditHeadingOverlay = '';
    this.host.setAttribute('aria-hidden', 'true');
    this.host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483645!important;';
    const shadow = this.host.attachShadow({ mode: 'open' });
    const style = this.document.createElement('style');
    style.textContent = `
      :host { pointer-events:none; color-scheme:light; }
      * { box-sizing:border-box; pointer-events:none; }
      .heading { position:fixed; border:1px dashed #6540a2; box-shadow:0 0 0 1px #fff; }
      .label { position:absolute; padding:2px 5px; border:1px solid #fff; border-radius:3px;
        background:#59328d; color:#fff; font:650 12px/1.3 ui-monospace,monospace; white-space:nowrap; }
    `;
    this.layer = this.document.createElement('div');
    shadow.append(style, this.layer);
    this.document.documentElement.append(this.host);
    this.resizeObserver = view.ResizeObserver ? new view.ResizeObserver(this.geometry) : null;
    this.stopObserving = observePage(this.document, records => {
      if (records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1
        && ((node as Element).matches('iframe, frame') || (node as Element).querySelector('iframe, frame'))))) this.framesChanged();
      this.schedule(true);
    });
    view.addEventListener('scroll', this.geometry, { capture: true, passive: true });
    view.addEventListener('resize', this.refresh, { passive: true });
    this.document.addEventListener('load', this.refresh, true);
    this.document.addEventListener('transitionend', this.refresh, true);
    this.document.addEventListener('animationend', this.refresh, true);
    this.schedule(true);
  }

  private draw(): void {
    const view = this.document.defaultView!;
    const labels: HTMLElement[] = [];
    for (const heading of this.headings) {
      if (!heading.isConnected || isExcluded(heading, 'image')) continue;
      const rect = clippedRect(heading.getBoundingClientRect(), heading, view);
      if (!rect) continue;
      const mark = this.document.createElement('div');
      mark.className = 'heading';
      mark.dataset.auditHeadingLevel = heading.tagName.slice(1);
      mark.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
      const label = this.document.createElement('span');
      label.className = 'label';
      label.textContent = heading.tagName.toUpperCase();
      // Privilégier les marges sans sortir de la fenêtre ou du conteneur qui rogne le titre.
      const left = clippedRect(new DOMRect(rect.left - 34, rect.top, 31, 22), heading, view);
      const above = clippedRect(new DOMRect(rect.left, rect.top - 24, 31, 22), heading, view);
      label.style.cssText = left?.width === 31 && left.height === 22 ? 'right:100%;top:0;margin-right:3px;'
        : above?.width === 31 && above.height === 22 ? 'left:0;bottom:100%;margin-bottom:2px;'
        : 'right:0;top:0;';
      mark.append(label); labels.push(mark);
    }
    this.layer?.replaceChildren(...labels);
  }

  clear(): void {
    const view = this.document.defaultView!;
    view.cancelAnimationFrame(this.frame);
    this.frame = 0; this.recollect = false;
    this.stopObserving?.(); this.stopObserving = null;
    this.resizeObserver?.disconnect(); this.resizeObserver = null;
    view.removeEventListener('scroll', this.geometry, true);
    view.removeEventListener('resize', this.refresh);
    this.document.removeEventListener('load', this.refresh, true);
    this.document.removeEventListener('transitionend', this.refresh, true);
    this.document.removeEventListener('animationend', this.refresh, true);
    this.host?.remove(); this.host = this.layer = null;
    this.headings = [];
  }
}
