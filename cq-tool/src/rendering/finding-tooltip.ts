import { isErrorFinding } from '../core/registry';
import type { AuditResult } from '../core/types';
import { isExtensionNode } from '../page/exclusions';
import { createTargetValidator } from '../page/targets';
import { elementClientRects } from '../page/element-rects';
import { CHECK_HELP } from '../ui/help';

interface Entry { result: AuditResult; range?: Range }
interface Point { x: number; y: number }

/** Examine la branche sous le pointeur au plus une fois par image. */
export class FindingTooltip {
  readonly element: HTMLElement;
  private entries = new WeakMap<Node, Entry[]>();
  private listeners?: AbortController;
  private hoverFrame = 0;
  private pending: { target: Element; point: Point } | null = null;
  private leaveTimer: ReturnType<typeof setTimeout> | undefined;
  private shown: AuditResult[] = [];
  private trigger: Element | null = null;
  private point: Point | undefined;
  private pointer: Point | undefined;
  private dismissedAt: Point | undefined;

  constructor(private readonly document: Document, private readonly panel?: HTMLElement) {
    this.element = document.createElement('aside');
    this.element.className = 'tip';
    this.element.lang = 'fr';
    this.element.setAttribute('popover', 'manual');
    this.element.setAttribute('role', 'tooltip');
    this.element.hidden = true;
  }

  update(results: readonly AuditResult[], ranges: ReadonlyMap<AuditResult, Range>): void {
    this.entries = new WeakMap();
    let active = false;
    const add = (node: Node, entry: Entry) => {
      const group = this.entries.get(node);
      if (group) group.push(entry);
      else this.entries.set(node, [entry]);
      active = true;
    };
    for (const result of results) {
      if (!result.valid) continue;
      const target = result.target;
      if (target.kind === 'text') {
        const range = ranges.get(result);
        if (range) {
          const node = range.commonAncestorContainer;
          add(node.nodeType === 1 ? node : node.parentElement!, { result, range });
        }
      } else if (target.kind === 'elements') {
        for (const element of target.elements) add(element, { result });
      } else if (target.kind === 'element' || (target.kind === 'inspection' && !target.pageInfo)) {
        add(target.element, { result });
      }
    }
    if (!active) { this.clear(); return; }
    if (this.trigger) this.show(this.trigger, this.point);
    if (this.listeners && !this.listeners.signal.aborted) return;
    this.listeners = new AbortController();
    const options = { capture: true, passive: true, signal: this.listeners.signal };
    this.document.addEventListener('pointerover', this.pointerMove, options);
    this.document.addEventListener('pointermove', this.pointerMove, options);
    this.document.addEventListener('pointerout', event => { if (!event.relatedTarget) this.dismiss(); }, options);
    this.document.addEventListener('pointerdown', this.dismiss, options);
    this.document.addEventListener('focusin', event => {
      const target = event.target;
      if (target instanceof Element && target.matches(':focus-visible')) this.show(target);
    }, options);
    this.document.addEventListener('focusout', this.dismiss, options);
    this.document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        this.dismissedAt = this.pointer;
        this.dismiss();
      }
    }, options);
    this.document.defaultView!.addEventListener('blur', this.dismiss, options);
  }

  private pointerMove = (event: PointerEvent): void => {
    const point = { x: event.clientX, y: event.clientY };
    this.pointer = point;
    // Fermer la bulle révèle une cible dessous sans que la souris ait bougé.
    if (this.dismissedAt?.x === point.x && this.dismissedAt.y === point.y) return;
    this.dismissedAt = undefined;
    if (event.composedPath().includes(this.element)) {
      this.pending = null;
      clearTimeout(this.leaveTimer);
      this.leaveTimer = undefined;
      return;
    }
    const target = event.target;
    if (event.pointerType === 'touch' || event.buttons || !(target instanceof Element) || isExtensionNode(target)) {
      this.dismiss();
      return;
    }
    this.pending = { target, point };
    if (!this.hoverFrame) this.hoverFrame = this.document.defaultView!.requestAnimationFrame(() => {
      this.hoverFrame = 0;
      const hover = this.pending;
      this.pending = null;
      if (hover) this.show(hover.target, hover.point, true);
    });
  };

  private show(target: Element, point?: Point, fromPointer = false): void {
    const hits: AuditResult[] = [];
    let anchor: DOMRect | undefined;
    const validate = createTargetValidator();
    for (let node: Element | null = target; node; node = node.parentElement) {
      const entries = this.entries.get(node);
      if (!entries) continue;
      for (const { result, range } of entries) {
        if (!point && range) continue;
        const rect = (range ? Array.from(range.getClientRects()) : elementClientRects(node)).find(bounds => bounds.width && bounds.height
          && (!point || (point.x >= bounds.left && point.x < bounds.right && point.y >= bounds.top && point.y < bounds.bottom)));
        if (rect && result.valid && ((fromPointer && this.shown.includes(result)) || validate(result.target))) {
          if (!hits.includes(result)) hits.push(result);
          anchor ??= rect;
        }
      }
    }
    if (anchor) {
      clearTimeout(this.leaveTimer);
      this.leaveTimer = undefined;
      this.trigger = target;
      this.point = point;
      if (hits.length === this.shown.length && hits.every((result, i) => result === this.shown[i])) return;
      this.shown = hits;
      this.element.replaceChildren(...hits.map(result => {
        const group = this.document.createElement('section');
        const level = this.document.createElement('small');
        const error = isErrorFinding(result);
        level.className = error ? 'error' : '';
        level.textContent = error ? 'Erreur détectée' : 'À vérifier';
        const title = this.document.createElement('strong');
        title.textContent = result.message;
        const explanation = this.document.createElement('p');
        explanation.textContent = result.detail ?? CHECK_HELP[result.checkId];
        group.append(level, title, explanation);
        return group;
      }));
      this.place(anchor, point);
      return;
    }
    if (fromPointer && this.shown.length) {
      // Laisser traverser l’espace entre le repère et la bulle.
      this.leaveTimer ??= setTimeout(() => this.hide(), 160);
    } else if (this.shown.length) {
      this.dismiss();
    }
  }

  private place(anchor: DOMRect, point?: Point): void {
    const view = this.document.defaultView!;
    const x = point?.x ?? anchor.left;
    const y = point?.y ?? anchor.top;
    const right = this.panel && !this.panel.hidden ? this.panel.getBoundingClientRect().left : view.innerWidth;
    this.element.style.maxWidth = `${Math.max(0, right - 16)}px`;
    this.element.hidden = false;
    // La couche supérieure passe devant les images, les repères et les dialogues du site.
    this.element.showPopover?.();
    const { width, height } = this.element.getBoundingClientRect();
    const left = x > right / 2 ? x - width + 12 : x - 12;
    const below = Math.min(anchor.bottom, y + 20) + 6;
    const above = Math.max(anchor.top, y - 20) - height - 6;
    this.element.style.left = `${Math.max(8, Math.min(left, right - width - 8))}px`;
    this.element.style.top = `${Math.max(8, Math.min(below + height + 8 <= view.innerHeight ? below : above, view.innerHeight - height - 8))}px`;
  }

  private hide(): void {
    clearTimeout(this.leaveTimer);
    this.leaveTimer = undefined;
    if (this.element.isConnected) this.element.hidePopover?.();
    this.element.hidden = true;
    this.shown = [];
    this.trigger = null;
    this.point = undefined;
  }

  dismiss = (): void => {
    this.document.defaultView!.cancelAnimationFrame(this.hoverFrame);
    this.hoverFrame = 0;
    this.pending = null;
    this.hide();
  };

  clear(): void {
    this.dismiss();
    this.pointer = undefined;
    this.dismissedAt = undefined;
    this.listeners?.abort();
    this.entries = new WeakMap();
  }
}
