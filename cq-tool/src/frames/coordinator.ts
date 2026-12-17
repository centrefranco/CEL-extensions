import { browser } from 'wxt/browser';
import { readFilters, sameFilters } from '../core/filters';
import type { AuditFilters, FixReply, Target } from '../core/types';
import { isFrameSnapshot, record, type FrameControl, type FrameEntry, type FrameVisibility } from './protocol';

interface FrameInfo { frameId: number; parentFrameId: number }

export class FrameCoordinator {
  private readonly epoch = crypto.randomUUID();
  private revision = 0;
  private active = false;
  private showImageAlts = false;
  private showHeadingLevels = false;
  private showTabOrder = false;
  private get enabled(): boolean { return this.active || this.showImageAlts || this.showHeadingLevels || this.showTabOrder; }
  private autoScan = true;
  private excludeMediaFrames = false;
  private filters: AuditFilters = { typography: true, images: true };
  private frames: FrameInfo[] = [];
  private readonly snapshots = new Map<number, FrameEntry>();
  private readonly failures = new Set<number>();
  private readonly requests = new Map<number, number>();
  private inventory = 0;
  private loading = false;
  private readonly pending = new Set<number>();
  private children: FrameVisibility[] = [];

  constructor(private readonly update: (entries: FrameEntry[], limitations: string[], pending: boolean) => void) {}

  private publish(): void {
    const visible = (frame: FrameInfo, seen = new Set<number>()): boolean => {
      if (seen.has(frame.frameId)) return false;
      seen.add(frame.frameId);
      const entry = this.snapshots.get(frame.frameId);
      const parent = frame.parentFrameId === 0 ? null : this.frames.find(item => item.frameId === frame.parentFrameId);
      const children = parent ? this.snapshots.get(parent.frameId)?.snapshot.children ?? [] : this.children;
      if (entry && children.some(item => item.documentToken === entry.snapshot.documentToken && !item.visible)) return false;
      return !parent || visible(parent, seen);
    };
    this.update(this.frames.flatMap(frame => this.snapshots.has(frame.frameId) && visible(frame) ? [this.snapshots.get(frame.frameId)!] : []),
      this.failures.size ? [`${this.failures.size} ${this.failures.size > 1 ? 'iframes inaccessibles ou non HTML' : 'iframe inaccessible ou non HTML'}.`] : [],
      this.loading || this.pending.size > 0);
  }

  setVisibility(children: FrameVisibility[]): void { this.children = children; this.publish(); }

  private control(scan: boolean): FrameControl {
    return { epoch: this.epoch, revision: this.revision, active: this.active, autoScan: this.autoScan, filters: { ...this.filters }, scan, excludeMediaFrames: this.excludeMediaFrames, showImageAlts: this.showImageAlts, showHeadingLevels: this.showHeadingLevels, showTabOrder: this.showTabOrder };
  }

  private async call(frameId: number, command: Record<string, unknown>): Promise<unknown> {
    return browser.runtime.sendMessage({ type: 'audit-frame-call', frameId, command });
  }

  private async query(frame: FrameInfo, scan: boolean, configure: boolean): Promise<void> {
    const request = (this.requests.get(frame.frameId) ?? 0) + 1;
    this.requests.set(frame.frameId, request);
    this.pending.add(frame.frameId);
    const revision = this.revision;
    try {
      const snapshot = await this.call(frame.frameId, configure
        ? { type: 'audit-frame-control', control: this.control(scan) }
        : { type: 'audit-frame-snapshot', epoch: this.epoch });
      if (!this.enabled || revision !== this.revision || this.requests.get(frame.frameId) !== request) return;
      if (!isFrameSnapshot(snapshot) || snapshot.epoch !== this.epoch || snapshot.revision !== this.revision) {
        this.snapshots.delete(frame.frameId);
        this.failures.add(frame.frameId);
      } else {
        this.snapshots.set(frame.frameId, { ...frame, snapshot });
        this.failures.delete(frame.frameId);
      }
    } catch {
      if (!this.enabled || revision !== this.revision || this.requests.get(frame.frameId) !== request) return;
      this.snapshots.delete(frame.frameId);
      this.failures.add(frame.frameId);
    }
    this.pending.delete(frame.frameId);
    this.publish();
  }

  async refresh(scan = false, configure = false): Promise<void> {
    if (!this.enabled) return;
    const inventory = ++this.inventory;
    let revision = this.revision;
    this.loading = true;
    this.publish();
    try {
      const value: unknown = await browser.runtime.sendMessage({ type: 'audit-frame-list', excludeMediaFrames: this.excludeMediaFrames });
      if (!this.enabled || inventory !== this.inventory || revision !== this.revision) return;
      if (!Array.isArray(value)) throw new Error('Liste des cadres indisponible');
      const next = value.filter((item): item is FrameInfo => record(item) && typeof item.frameId === 'number' && item.frameId > 0 && typeof item.parentFrameId === 'number');
      const removed = this.frames.filter(frame => !next.some(item => item.frameId === frame.frameId));
      if (removed.length) {
        for (const frame of removed) void this.call(frame.frameId, { type: 'audit-frame-stop', epoch: this.epoch, revision }).catch(() => undefined);
        revision = ++this.revision;
        configure = true;
      }
      this.frames = next;
      const present = new Set(this.frames.map(frame => frame.frameId));
      for (const id of this.snapshots.keys()) if (!present.has(id)) this.snapshots.delete(id);
      for (const id of this.failures) if (!present.has(id)) this.failures.delete(id);
      for (const id of this.requests.keys()) if (!present.has(id)) this.requests.set(id, this.requests.get(id)! + 1);
      for (const id of this.pending) if (!present.has(id)) this.pending.delete(id);
      this.loading = false;
      for (const frame of this.frames) this.pending.add(frame.frameId);
      this.publish();
      await Promise.all(this.frames.map(frame => this.query(frame, this.active && (scan || (this.autoScan && !this.snapshots.has(frame.frameId))), configure || !this.snapshots.has(frame.frameId))));
    } catch {
      if (this.enabled && revision === this.revision) {
        this.loading = false;
        this.pending.clear();
        this.update([...this.snapshots.values()], ['La liste des iframes n’a pas pu être vérifiée.'], false);
      }
    }
  }

  setExcludeMediaFrames(enabled: boolean): void {
    if (this.excludeMediaFrames === enabled) return;
    this.excludeMediaFrames = enabled;
    this.revision++;
    if (this.enabled) void this.refresh(false, true);
  }

  analyze(): void {
    this.active = true;
    this.revision++;
    void this.refresh(true, true);
  }

  configure(filters: AuditFilters, autoScan: boolean, showImageAlts = this.showImageAlts, showHeadingLevels = this.showHeadingLevels, showTabOrder = this.showTabOrder): void {
    if (sameFilters(this.filters, filters) && this.autoScan === autoScan && this.showImageAlts === showImageAlts && this.showHeadingLevels === showHeadingLevels && this.showTabOrder === showTabOrder) return;
    this.filters = readFilters(filters);
    this.autoScan = autoScan;
    const wasEnabled = this.enabled;
    this.showImageAlts = showImageAlts;
    this.showHeadingLevels = showHeadingLevels;
    this.showTabOrder = showTabOrder;
    if (wasEnabled && !this.enabled) { this.stop(); return; }
    this.revision++;
    if (this.enabled) void this.refresh(false, true);
  }

  changed(frameId: number): void {
    if (!this.enabled) return;
    const frame = this.frames.find(item => item.frameId === frameId);
    if (frame) void this.query(frame, false, false);
    else void this.refresh();
  }

  navigated(frameId: number): void {
    this.snapshots.delete(frameId);
    this.failures.delete(frameId);
    this.requests.set(frameId, (this.requests.get(frameId) ?? 0) + 1);
    this.pending.delete(frameId);
    // Les descendants de l’ancien document n’existent plus non plus.
    for (const frame of this.frames.filter(item => item.parentFrameId === frameId)) this.navigated(frame.frameId);
    this.publish();
  }

  async clearSelection(): Promise<void> {
    await Promise.all(this.frames.map(frame => this.call(frame.frameId, { type: 'audit-frame-clear-selection', epoch: this.epoch }).catch(() => undefined)));
  }

  async select(target: Extract<Target, { kind: 'frame' }>, part = 0): Promise<boolean> {
    try {
      return await this.call(target.frameId, { type: 'audit-frame-select', epoch: this.epoch, documentToken: target.documentToken, resultId: target.resultId, part }) === true;
    } catch { return false; }
  }

  async edit(target: Extract<Target, { kind: 'frame' }>, undoId?: string): Promise<FixReply> {
    try {
      if (!this.active) return { ok: false, message: 'Le suivi de cette iframe est arrêté.' };
      const reply = await this.call(target.frameId, { type: undoId ? 'audit-frame-undo' : 'audit-frame-fix',
        epoch: this.epoch, revision: this.revision, documentToken: target.documentToken, resultId: target.resultId, ...(undoId ? { undoId } : {}) });
      if (record(reply) && typeof reply.ok === 'boolean' && typeof reply.message === 'string'
        && (reply.undoId === undefined || typeof reply.undoId === 'string')) return {
          ok: reply.ok, message: reply.message, ...(typeof reply.undoId === 'string' ? { undoId: reply.undoId } : {}),
        };
    } catch { /* Le cadre peut avoir navigué pendant la commande. */ }
    return { ok: false, message: 'La cible de cette iframe n’est plus disponible. Réanalysez la page.' };
  }

  stop(): void {
    this.active = false;
    this.showImageAlts = false;
    this.showHeadingLevels = false;
    this.showTabOrder = false;
    this.revision++;
    this.inventory++;
    this.snapshots.clear();
    this.failures.clear();
    this.pending.clear();
    this.loading = false;
    this.publish();
    for (const frame of this.frames) void this.call(frame.frameId, { type: 'audit-frame-stop', epoch: this.epoch, revision: this.revision }).catch(() => undefined);
  }
}
