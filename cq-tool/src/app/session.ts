import type { AuditFilters, FixReply, SessionSnapshot } from '../core/types';
import { readFilters, sameFilters, visibleResults } from '../core/filters';
import { runChecks } from '../core/run-checks';
import { observePage } from '../page/observe';
import { isExtensionNode } from '../page/exclusions';
import { auditClasses } from '../page/scroll-presentation';
import { createTargetValidator } from '../page/targets';
import { Marks } from '../rendering/overlays';
import { ResultSelection } from './selection';
import { ScanScheduler } from './scan-scheduler';
import { ShowImageAlts } from '../tools/show-image-alts';
import { ShowHeadingLevels } from '../tools/show-heading-levels';
import { ShowTabOrder } from '../tools/show-tab-order';
import { prepareNbsp } from '../fixes/insert-nbsp';
import { CorrectionHistory } from '../fixes/history';
import { mountPanel, type AuditUI } from '../ui/mount';
import type { FrameEntry } from '../frames/protocol';
import type { Target } from '../core/types';

let nextSession = 1;
const instances = new WeakMap<Document, AuditSession>();

interface SessionOptions {
  filters?: AuditFilters;
  onFiltersChanged?: (filters: AuditFilters) => void;
  autoScan?: boolean;
  onAutoScanChanged?: (enabled: boolean) => void;
  onExcludeMediaFramesChanged?: (enabled: boolean) => void;
  onImageAltsChanged?: (enabled: boolean) => void;
  onHeadingLevelsChanged?: (enabled: boolean) => void;
  onTabOrderChanged?: (enabled: boolean) => void;
  headless?: boolean;
  scanDocument?: boolean;
  onSnapshot?: () => void;
  onAnalyze?: () => void;
  onStop?: () => void;
  onFramesChanged?: () => void;
  onSelectFrame?: (target: Extract<Target, { kind: 'frame' }>, part: number) => Promise<boolean>;
  onFixFrame?: (target: Extract<Target, { kind: 'frame' }>) => Promise<FixReply>;
  onUndoFrame?: (target: Extract<Target, { kind: 'frame' }>, undoId: string) => Promise<FixReply>;
  onClearFrameSelection?: () => void | Promise<void>;
}

export class AuditSession {
  private readonly ui: AuditUI | null;
  private readonly marks: Marks;
  private readonly imageAlts: ShowImageAlts;
  private readonly headingLevels: ShowHeadingLevels;
  private readonly tabOrder: ShowTabOrder;
  private readonly correctionHistory = new CorrectionHistory();
  private corrections: Array<{ undoId: string; target?: Extract<Target, { kind: 'frame' }> }> = [];
  private correcting = false;
  private editEpoch = 0;
  private editNotice: string | null = null;
  private readonly revisions = new WeakMap<Element, number>();
  private readonly inheritedRevisions = new WeakMap<Element, number>();
  private generation = 0;
  private sessionId = nextSession++;
  private active = false;
  private destroyed = false;
  private running = false;
  private dirty = false;
  private stopObserving: (() => void) | null = null;
  private readonly scheduler = new ScanScheduler(() => { void this.run(); });
  private readonly selection: ResultSelection;
  private frames: FrameEntry[] = [];
  private frameLimitations: string[] = [];
  private framesPending = false;
  private snapshot: SessionSnapshot = {
    status: 'idle', results: [], error: null,
    coverage: { partial: false, limitations: [], usedLanguageFallback: false },
    filters: readFilters(null),
    autoScan: true,
  };

  private readonly geometryChanged = (event?: Event) => {
    if (!this.active || event?.composedPath().some(target => target instanceof Node && isExtensionNode(target))) return;
    const root = this.document.documentElement;
    this.inheritedRevisions.set(root, (this.inheritedRevisions.get(root) ?? 0) + 1);
    if (this.snapshot.autoScan) this.snapshot.results.forEach(result => { result.valid = false; });
    this.changed();
  };
  private readonly pageHidden = () => this.stop(false);

  constructor(private readonly document: Document, private readonly onActiveChanged: (active: boolean) => void = () => {}, private readonly options: SessionOptions = {}) {
    this.snapshot.filters = readFilters(options.filters);
    this.snapshot.autoScan = options.autoScan ?? true;
    this.ui = options.headless ? null : mountPanel({
      analyze: () => this.analyze(), stop: () => this.stop(), select: (id, part) => { void this.selection.select(id, part); },
      correct: id => { void this.correctResult(id); }, undo: () => { void this.undoCorrection(); },
      filtersChanged: filters => this.setFilters(filters),
      autoScanChanged: enabled => this.setAutoScan(enabled),
      excludeMediaFramesChanged: enabled => this.setExcludeMediaFrames(enabled),
      imageAltsChanged: enabled => this.setImageAlts(enabled),
      headingLevelsChanged: enabled => this.setHeadingLevels(enabled),
      tabOrderChanged: enabled => this.setTabOrder(enabled),
    });
    this.marks = new Marks(document, this.ui?.panel);
    this.imageAlts = new ShowImageAlts(document, () => this.options.onFramesChanged?.());
    this.headingLevels = new ShowHeadingLevels(document, () => this.options.onFramesChanged?.());
    this.tabOrder = new ShowTabOrder(document, () => this.options.onFramesChanged?.());
    this.selection = new ResultSelection(this.ui, this.marks, {
      isActive: () => this.active,
      autoScan: () => this.snapshot.autoScan,
      results: this.visibleResults,
      notice: message => { this.snapshot.notice = message; },
      changed: () => this.changed(),
      publish: () => this.publish(),
      updateUI: () => this.ui?.update(this.getSnapshot()),
      clearFrames: () => this.options.onClearFrameSelection?.(),
      selectFrame: (target, part) => this.options.onSelectFrame?.(target, part) ?? Promise.resolve(false),
    });
    document.defaultView!.addEventListener('resize', this.geometryChanged, { passive: true });
    document.defaultView!.addEventListener('pagehide', this.pageHidden);
    document.addEventListener('load', this.mediaChanged, true);
    document.addEventListener('error', this.mediaChanged, true);
    document.addEventListener('change', this.geometryChanged, true);
    this.publish();
  }

  open(): void { if (!this.destroyed) this.ui?.open(); }

  private readonly mediaChanged = (event: Event) => {
    if (event.target instanceof HTMLImageElement) this.geometryChanged();
  }

  setImageAlts(enabled: boolean, notify = true): void {
    if (this.destroyed || (this.snapshot.showImageAlts === true) === enabled) return;
    this.snapshot.showImageAlts = enabled;
    if (enabled && this.snapshot.status === 'stopped') this.snapshot.status = 'idle';
    this.imageAlts.setEnabled(enabled && this.options.scanDocument !== false);
    this.publish();
    if (notify) this.options.onImageAltsChanged?.(enabled);
  }

  setHeadingLevels(enabled: boolean, notify = true): void {
    if (this.destroyed || (this.snapshot.showHeadingLevels === true) === enabled) return;
    this.snapshot.showHeadingLevels = enabled;
    if (enabled && this.snapshot.status === 'stopped') this.snapshot.status = 'idle';
    this.headingLevels.setEnabled(enabled && this.options.scanDocument !== false);
    this.publish();
    if (notify) this.options.onHeadingLevelsChanged?.(enabled);
  }

  setTabOrder(enabled: boolean, notify = true): void {
    if (this.destroyed || (this.snapshot.showTabOrder === true) === enabled) return;
    this.snapshot.showTabOrder = enabled;
    if (enabled && this.snapshot.status === 'stopped') this.snapshot.status = 'idle';
    this.tabOrder.setEnabled(enabled && this.options.scanDocument !== false);
    this.publish();
    if (notify) this.options.onTabOrderChanged?.(enabled);
  }

  getSnapshot(): SessionSnapshot {
    const results = [...this.snapshot.results, ...this.frames.flatMap(({ frameId, snapshot }) => snapshot.results.map(result => ({
      ...result, id: `frame:${frameId}:${snapshot.documentToken}:${result.id}`, frameLabel: snapshot.label,
      target: { kind: 'frame' as const, frameId, documentToken: snapshot.documentToken, resultId: result.id },
    })))];
    const limitations = [...this.snapshot.coverage.limitations, ...this.frameLimitations,
      ...this.frames.flatMap(({ snapshot }) => [
        ...snapshot.coverage.limitations.map(text => `Iframe ${snapshot.label} : ${text}`),
        ...(snapshot.error ? [`Iframe ${snapshot.label} : ${snapshot.error}`] : []),
      ])];
    let status = this.snapshot.status;
    if (this.active && status !== 'error') {
      if (this.framesPending || this.frames.some(frame => ['analyzing', 'updating'].includes(frame.snapshot.status))) status = 'updating';
      else if (!['analyzing', 'updating'].includes(status) && this.frames.some(frame => frame.snapshot.status === 'outdated'
        || (!this.snapshot.autoScan && frame.snapshot.status === 'idle'))) status = 'outdated';
    }
    return { ...this.snapshot, status, results, correcting: this.correcting, canUndo: this.corrections.length > 0,
      ...(!this.snapshot.notice && this.editNotice ? { notice: this.editNotice } : {}), coverage: {
      partial: this.snapshot.coverage.partial || limitations.length > 0 || this.frames.some(frame => frame.snapshot.coverage.partial),
      limitations, usedLanguageFallback: this.snapshot.coverage.usedLanguageFallback || this.frames.some(frame => frame.snapshot.coverage.usedLanguageFallback),
    } };
  }

  setFrames(frames: FrameEntry[], limitations: string[], pending: boolean): void {
    if (this.destroyed) return;
    this.frames = frames;
    this.frameLimitations = limitations;
    this.framesPending = pending;
    this.publish();
  }

  clearSelection(): void { this.selection.cancel(); this.marks.update(this.visibleResults(), null); }

  async selectResult(id: string, part = 0): Promise<boolean> { await this.selection.select(id, part); return this.selection.selectedId === id; }

  private editReply(ok: boolean, message: string, undoId?: string): FixReply {
    this.editNotice = message;
    this.snapshot.notice = null;
    this.publish();
    return { ok, message, ...(undoId ? { undoId } : {}) };
  }

  private canEdit(): boolean {
    return this.active && !this.destroyed && !this.running && !this.correcting
      && !['analyzing', 'updating'].includes(this.getSnapshot().status);
  }

  private rescanAfterEdit(): void {
    this.generation++;
    this.selection.cancel();
    const validate = createTargetValidator();
    this.snapshot.results.forEach(result => { if (!validate(result.target)) result.valid = false; });
    this.dirty = true;
    this.snapshot.status = 'updating';
    this.schedule(true); // Une correction explicite réanalyse aussi en mode manuel.
  }

  async correctResult(id: string): Promise<FixReply> {
    if (!this.canEdit()) return { ok: false, message: 'Attendez la fin de l’analyse avant de corriger.' };
    const result = this.visibleResults().find(item => item.id === id && item.fixId === 'insert-nbsp');
    if (!result) return this.editReply(false, 'Ce résultat n’est plus disponible. Réanalysez la page.');
    const epoch = ++this.editEpoch;
    this.correcting = true;
    this.publish();
    try {
      if (result.target.kind === 'frame') {
        const reply = await this.options.onFixFrame?.(result.target);
        if (epoch !== this.editEpoch || !this.active) return { ok: false, message: 'Correction interrompue.' };
        if (!reply?.ok || !reply.undoId) return this.editReply(false, reply?.message ?? 'La cible de cette iframe n’est plus disponible.');
        this.corrections.push({ undoId: reply.undoId, target: result.target });
      } else {
        const prepared = prepareNbsp(result);
        const undoId = prepared ? this.correctionHistory.apply(prepared) : null;
        if (!undoId) return this.editReply(false, 'La cible a changé. Réanalysez la page avant de corriger.');
        this.corrections.push({ undoId });
        this.rescanAfterEdit();
      }
      if (this.corrections.length > 50) this.corrections.shift();
      return this.editReply(true, 'Espace insécable insérée dans cette page. La correction peut être annulée.', this.corrections.at(-1)!.undoId);
    } catch {
      return epoch === this.editEpoch ? this.editReply(false, 'La correction n’a pas pu être confirmée. Réanalysez la page.')
        : { ok: false, message: 'Correction interrompue.' };
    } finally {
      if (epoch === this.editEpoch) { this.correcting = false; this.publish(); }
    }
  }

  async undoCorrection(expectedId?: string): Promise<FixReply> {
    if (!this.canEdit()) return { ok: false, message: 'Attendez la fin de l’analyse avant d’annuler.' };
    const entry = this.corrections.at(-1);
    if (!entry || (expectedId !== undefined && entry.undoId !== expectedId)) return this.editReply(false, 'Cette correction n’est plus disponible pour annulation.');
    const epoch = ++this.editEpoch;
    this.correcting = true;
    this.publish();
    try {
      const reply = entry.target ? await this.options.onUndoFrame?.(entry.target, entry.undoId) : null;
      if (epoch !== this.editEpoch || !this.active) return { ok: false, message: 'Annulation interrompue.' };
      const undone = entry.target ? reply?.ok === true : this.correctionHistory.undo(entry.undoId);
      this.corrections.pop();
      if (!undone) return this.editReply(false, 'Annulation impossible : la cible a changé ou n’est plus disponible. Le contenu actuel est conservé.');
      if (!entry.target) this.rescanAfterEdit();
      return this.editReply(true, 'Correction annulée dans cette page.');
    } catch {
      return epoch === this.editEpoch ? this.editReply(false, 'L’annulation n’a pas pu être confirmée. Réanalysez la page.')
        : { ok: false, message: 'Annulation interrompue.' };
    } finally {
      if (epoch === this.editEpoch) { this.correcting = false; this.publish(); }
    }
  }

  setFilters(filters: AuditFilters, notify = true): void {
    if (this.destroyed || sameFilters(filters, this.snapshot.filters)) return;
    this.snapshot.filters = readFilters(filters);
    this.selection.cancel();
    this.snapshot.notice = null;
    this.publish();
    if (notify) this.options.onFiltersChanged?.(readFilters(filters));
  }

  private visibleResults = () => visibleResults(this.getSnapshot().results, this.snapshot.filters);

  setExcludeMediaFrames(enabled: boolean, notify = true): void {
    if (this.destroyed || (this.snapshot.excludeMediaFrames === true) === enabled) return;
    this.snapshot.excludeMediaFrames = enabled;
    this.selection.cancel();
    this.publish();
    if (notify) this.options.onExcludeMediaFramesChanged?.(enabled);
  }

  setAutoScan(enabled: boolean, notify = true): void {
    if (this.destroyed || this.snapshot.autoScan === enabled) return;
    this.snapshot.autoScan = enabled;
    if (!enabled) {
      this.scheduler.cancel();
    }
    if (this.active && this.dirty) {
      this.snapshot.status = this.running ? 'analyzing' : enabled ? 'updating' : 'outdated';
      if (enabled && !this.running) this.schedule();
    }
    this.publish();
    if (notify) this.options.onAutoScanChanged?.(enabled);
  }

  resume(analyzing: boolean | null): void {
    if (this.destroyed) return;
    if (analyzing && !this.active && this.snapshot.autoScan) this.analyze(false);
    else if (!analyzing && this.active) this.stop(false);
    if ((analyzing === false || (analyzing && !this.snapshot.autoScan)) && this.snapshot.status === 'stopped') {
      this.snapshot.status = 'idle';
      this.publish();
    }
  }

  private revision = (element: Element): number => {
    let version = this.revisions.get(element) ?? 0;
    let current: Element | null = element;
    while (current) { version += this.inheritedRevisions.get(current) ?? 0; current = current.parentElement; }
    return version;
  };

  private publish(): void {
    if (this.destroyed) return;
    const snapshot = this.getSnapshot();
    this.ui?.update(snapshot);
    this.marks.update(visibleResults(snapshot.results, snapshot.filters), this.selection.selectedId);
    this.options.onSnapshot?.();
  }

  private mutations = (batch: readonly MutationRecord[]) => {
    const records = batch.filter(record => {
      if (record.type !== 'attributes' || !(record.target instanceof Element)) return true;
      const current = record.target.getAttributeNS(record.attributeNamespace, record.attributeName!);
      if (current === record.oldValue) return false;
      return record.attributeName !== 'class' || auditClasses(record.target, current) !== auditClasses(record.target, record.oldValue);
    });
    if (!records.length) return;
    if (records.some(record => (record.type === 'attributes' && ['id', 'src', 'srcdoc'].includes(record.attributeName ?? '') && (record.target as Element).matches('iframe, frame'))
      || [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1
      && ((node as Element).matches('iframe, frame') || (node as Element).querySelector('iframe, frame'))))) this.options.onFramesChanged?.();
    if (this.options.scanDocument === false) return;
    for (const record of records) {
      const element = record.target.nodeType === 1 ? record.target as Element : record.target.parentElement;
      if (record.type === 'attributes' && element) {
        // Langue et exclusions peuvent changer dans tout le sous-arbre.
        this.inheritedRevisions.set(element, (this.inheritedRevisions.get(element) ?? 0) + 1);
      } else {
        // Un ajout au body ne change pas le contenu de chaque paragraphe frère.
        let ancestor = element;
        while (ancestor) {
          this.revisions.set(ancestor, (this.revisions.get(ancestor) ?? 0) + 1);
          ancestor = ancestor.parentElement;
        }
        for (const node of [...record.addedNodes, ...record.removedNodes]) if (node.nodeType === 1) {
          const moved = node as Element;
          this.inheritedRevisions.set(moved, (this.inheritedRevisions.get(moved) ?? 0) + 1);
        }
      }
      if (!this.snapshot.autoScan) continue;
      for (const result of this.snapshot.results) {
        const roots = result.target.kind === 'text' ? [result.target.block.root]
          : result.target.kind === 'element' || result.target.kind === 'inspection' ? [result.target.element] : result.target.kind === 'elements' ? result.target.elements : [];
        const touched = roots.some(root => root.contains(record.target)
          || (record.type === 'attributes' && record.target.contains(root))
          || [...record.addedNodes, ...record.removedNodes].some(node => node.contains(root)));
        if (touched) result.valid = false;
      }
    }
    if (this.snapshot.autoScan) {
      const validate = createTargetValidator();
      for (const result of this.snapshot.results) {
        if (result.valid && !validate(result.target)) result.valid = false;
      }
    }
    this.changed();
  };

  private changed(): void {
    if (!this.active) return;
    this.dirty = true;
    this.snapshot.status = this.snapshot.autoScan ? 'updating' : this.running ? 'analyzing' : 'outdated';
    if (this.selection.selectedId && !this.snapshot.results.some(result => result.id === this.selection.selectedId && result.valid)) this.selection.cancel();
    this.publish();
    this.schedule();
  }

  private schedule(manual = false): void {
    if (!this.snapshot.autoScan && !manual) return;
    this.scheduler.schedule();
  }

  analyze(notify = true): void {
    if (this.destroyed || this.snapshot.status === 'analyzing' || this.snapshot.status === 'updating') return;
    this.generation++;
    this.active = true;
    if (notify) this.onActiveChanged(true);
    this.dirty = true;
    this.selection.cancel();
    this.stopObserving ??= observePage(this.document, this.mutations, true);
    this.snapshot.status = 'analyzing';
    this.snapshot.error = null;
    this.editNotice = null;
    this.options.onAnalyze?.();
    this.publish();
    void this.run();
  }

  private async run(): Promise<void> {
    this.scheduler.cancel();
    if (!this.active || this.running || this.destroyed) return;
    this.running = true;
    this.dirty = false;
    const generation = this.generation;
    try {
      const scan = this.options.scanDocument === false ? {
        results: [], coverage: { partial: false, limitations: [], usedLanguageFallback: false }, pending: false,
      } : await runChecks(this.document, {
        sessionId: this.sessionId,
        version: generation,
        revision: this.revision,
        cancelled: () => !this.active || this.generation !== generation || this.destroyed,
      });
      if (!this.active || this.generation !== generation || this.destroyed) return;
      const validate = createTargetValidator();
      this.snapshot.results = scan.results.filter(result => validate(result.target));
      this.snapshot.coverage = scan.coverage;
      this.snapshot.notice = null;
      this.dirty ||= scan.pending;
      this.snapshot.status = this.dirty ? this.snapshot.autoScan ? 'updating' : 'outdated' : 'live';
      this.publish();
    } catch (error) {
      if (!this.active || this.generation !== generation || this.destroyed) return;
      this.snapshot.results = [];
      this.snapshot.status = 'error';
      this.snapshot.error = error instanceof Error ? `L’analyse a échoué : ${error.message}` : 'L’analyse a échoué.';
      this.snapshot.notice = null;
      this.snapshot.coverage.partial = true;
      this.deactivate(true);
      this.publish();
    } finally {
      this.running = false;
      if (this.active && !this.destroyed) {
        if (generation !== this.generation) this.schedule(true);
        else if (this.dirty) this.schedule();
      }
    }
  }

  private deactivate(notify: boolean): void {
    this.active = false;
    this.editEpoch++;
    this.correcting = false;
    this.corrections = [];
    this.correctionHistory.clear();
    this.editNotice = null;
    if (notify) this.onActiveChanged(false);
    this.generation++;
    this.sessionId = nextSession++;
    this.dirty = false;
    this.stopObserving?.();
    this.stopObserving = null;
    this.scheduler.cancel();
    this.selection.cancel();
    this.frames = [];
    this.frameLimitations = [];
    this.framesPending = false;
    this.marks.clear();
    if (this.snapshot.showImageAlts) {
      this.snapshot.showImageAlts = false;
      if (notify) this.options.onImageAltsChanged?.(false);
    }
    this.imageAlts.clear();
    if (this.snapshot.showHeadingLevels) {
      this.snapshot.showHeadingLevels = false;
      if (notify) this.options.onHeadingLevelsChanged?.(false);
    }
    this.headingLevels.clear();
    if (this.snapshot.showTabOrder) {
      this.snapshot.showTabOrder = false;
      if (notify) this.options.onTabOrderChanged?.(false);
    }
    this.tabOrder.clear();
    this.options.onStop?.();
  }

  stop(notify = true): void {
    if (this.destroyed) return;
    if (this.snapshot.showImageAlts && notify) this.options.onImageAltsChanged?.(false);
    if (this.snapshot.showHeadingLevels && notify) this.options.onHeadingLevelsChanged?.(false);
    if (this.snapshot.showTabOrder && notify) this.options.onTabOrderChanged?.(false);
    this.snapshot = { status: 'stopped', results: [], error: null, coverage: { partial: false, limitations: [], usedLanguageFallback: false }, filters: this.snapshot.filters, autoScan: this.snapshot.autoScan, excludeMediaFrames: this.snapshot.excludeMediaFrames === true };
    this.deactivate(notify);
    this.publish();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.stop(false);
    this.destroyed = true;
    this.document.defaultView!.removeEventListener('resize', this.geometryChanged);
    this.document.defaultView!.removeEventListener('pagehide', this.pageHidden);
    this.document.removeEventListener('load', this.mediaChanged, true);
    this.document.removeEventListener('error', this.mediaChanged, true);
    this.document.removeEventListener('change', this.geometryChanged, true);
    this.marks.destroy();
    this.ui?.destroy();
    if (instances.get(this.document) === this) instances.delete(this.document);
  }
}

export function startAudit(onActiveChanged?: (active: boolean) => void, options?: SessionOptions): AuditSession {
  const existing = instances.get(document);
  if (existing) { existing.open(); return existing; }
  const session = new AuditSession(document, onActiveChanged, options);
  instances.set(document, session);
  return session;
}
