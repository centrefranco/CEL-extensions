import { isExcluded, ROOT_ATTRIBUTE } from '../page/exclusions';
import { observePage } from '../page/observe';
import { clippedRect } from '../rendering/geometry';

export function describeAlt(image: Element): { state: 'missing' | 'empty' | 'short' | 'text'; label: string } {
  const alt = image.getAttribute('alt');
  if (alt === null) return { state: 'missing', label: 'alt manquant' };
  const text = alt.trim();
  if (!text) return { state: 'empty', label: alt.length ? 'alt · espaces uniquement' : 'alt=""' };
  // Les mots sont séparés par les espaces Unicode; apostrophes et traits d’union restent dans le mot.
  const words = text.split(/\s+/u).length;
  return { state: words <= 3 ? 'short' : 'text', label: words <= 3
    ? `alt court · ${words} mot${words > 1 ? 's' : ''} — ${alt}` : `alt · ${alt}` };
}

/** Outil indépendant des scans et des filtres : aucune modification du contenu du site. */
export class ShowImageAlts {
  private host: HTMLElement | null = null;
  private layer: HTMLElement | null = null;
  private images: HTMLImageElement[] = [];
  private frame = 0;
  private recollect = false;
  private stopObserving: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;

  constructor(private readonly document: Document, private readonly framesChanged: () => void = () => {}) {}

  private readonly geometry = () => this.schedule(false);
  private schedule(recollect: boolean): void {
    if (!this.host) return;
    this.recollect ||= recollect;
    this.frame ||= this.document.defaultView!.requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.host) return;
      if (this.recollect) {
        this.recollect = false;
        this.images = Array.from(this.document.querySelectorAll('img')).filter(image => !isExcluded(image, 'image'));
        this.resizeObserver?.disconnect();
        this.images.forEach(image => this.resizeObserver?.observe(image));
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
    this.host.dataset.auditAltOverlay = '';
    this.host.setAttribute('aria-hidden', 'true');
    this.host.style.cssText = 'all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483645!important;';
    const shadow = this.host.attachShadow({ mode: 'open' });
    const style = this.document.createElement('style');
    style.textContent = `
      :host { pointer-events:none; color-scheme:light; }
      * { box-sizing:border-box; pointer-events:none; }
      .image-alt { position:fixed; border:2px solid #245d50; box-shadow:0 0 0 1px #fff,inset 0 0 0 1px #fff; }
      .label { position:absolute; top:0; left:0; width:max-content; padding:3px 6px; background:#174c40; color:#fff;
        font:600 12px/1.4 ui-monospace,monospace; text-align:left; white-space:pre-wrap; overflow-wrap:anywhere;
        border:1px solid #fff; border-radius:0 0 4px 0; box-shadow:0 2px 5px #0005; }
      .missing { border:5px dashed #b42318; background:repeating-linear-gradient(135deg,#b4231822 0 8px,transparent 8px 16px); }
      .missing .label { background:#b42318; font-weight:800; }
      .empty { border:2px dotted #1559a0; }
      .empty .label { background:#1559a0; }
      .short { border:3px solid #995100; }
      .short .label { background:#ffdc9b; color:#512b00; border-color:#995100; }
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

  private readonly refresh = () => this.schedule(true);

  private draw(): void {
    const view = this.document.defaultView!;
    const labels: HTMLElement[] = [];
    for (const image of this.images) {
      if (!image.isConnected || isExcluded(image, 'image')) continue;
      const rect = clippedRect(image.getBoundingClientRect(), image, view);
      if (!rect) continue;
      const { state, label } = describeAlt(image);
      const mark = this.document.createElement('div');
      mark.className = `image-alt ${state}`;
      mark.dataset.auditAltState = state;
      mark.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px;`;
      const text = this.document.createElement('span');
      text.className = 'label';
      text.textContent = label;
      // Une étiquette peut dépasser une petite image pour rester lisible, sans sortir de la fenêtre.
      text.style.maxWidth = `${Math.max(0, Math.min(Math.max(rect.width, 180), view.innerWidth - rect.left - 8))}px`;
      mark.append(text);
      labels.push(mark);
    }
    this.layer?.replaceChildren(...labels);
  }

  clear(): void {
    const view = this.document.defaultView!;
    view.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.recollect = false;
    this.stopObserving?.();
    this.stopObserving = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    view.removeEventListener('scroll', this.geometry, true);
    view.removeEventListener('resize', this.refresh);
    this.document.removeEventListener('load', this.refresh, true);
    this.document.removeEventListener('transitionend', this.refresh, true);
    this.document.removeEventListener('animationend', this.refresh, true);
    this.host?.remove();
    this.host = this.layer = null;
    this.images = [];
  }
}
