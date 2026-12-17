import { browser } from 'wxt/browser';
import { AuditSession } from '../app/session';
import { frameSnapshot, isFrameControl, record, type FrameControl } from './protocol';
import type { installFrameReveal } from './reveal';

export function startFrameWorker(onInvalidated: (callback: () => void) => void, reveal: ReturnType<typeof installFrameReveal>): void {
  const documentToken = crypto.randomUUID();
  let control: FrameControl | null = null;
  let invalidated = false;
  const stopped = new Map<string, number>();
  const session = new AuditSession(document, undefined, {
    headless: true,
    onSnapshot: () => {
      if (control && !invalidated) void browser.runtime.sendMessage({ type: 'audit-frame-changed' }).catch(() => undefined);
    },
    onFramesChanged: () => {
      if ((control?.active || control?.showImageAlts || control?.showHeadingLevels || control?.showTabOrder) && !invalidated) void browser.runtime.sendMessage({ type: 'audit-frames-changed' }).catch(() => undefined);
    },
  });
  const snapshot = () => control ? frameSnapshot(session.getSnapshot(), control, documentToken, document, reveal.visibility()) : null;
  reveal.onChanged(() => {
    if (control?.active && !invalidated) void browser.runtime.sendMessage({ type: 'audit-frame-changed' }).catch(() => undefined);
  });
  const onMessage = (message: unknown, sender: { id?: string }) => {
    if (sender.id !== browser.runtime.id || !record(message)) return undefined;
    if (message.type === 'audit-frame-probe') return Promise.resolve({ documentToken });
    if (message.type === 'audit-frame-control' && isFrameControl(message.control)) {
      if (message.documentToken !== documentToken) return Promise.resolve(null);
      const next = message.control;
      if ((stopped.get(next.epoch) ?? -1) >= next.revision) return Promise.resolve(null);
      if (control?.epoch === next.epoch && next.revision < control.revision) return Promise.resolve(snapshot());
      control = next;
      reveal.register(documentToken);
      session.setFilters(next.filters, false);
      session.setAutoScan(next.autoScan, false);
      if (!next.active) session.stop(false);
      else if (next.scan) session.analyze(false);
      else if (next.autoScan) session.resume(true);
      session.setImageAlts(next.showImageAlts === true, false);
      session.setHeadingLevels(next.showHeadingLevels === true, false);
      session.setTabOrder(next.showTabOrder === true, false);
      return Promise.resolve(snapshot());
    }
    if (message.type === 'audit-frame-stop' && typeof message.epoch === 'string' && typeof message.revision === 'number') {
      stopped.set(message.epoch, Math.max(stopped.get(message.epoch) ?? -1, message.revision));
      if (control?.epoch === message.epoch && message.revision >= control.revision) {
        control = { ...control, revision: message.revision, active: false };
        session.stop(false);
      }
      return Promise.resolve(true);
    }
    if (!control || message.epoch !== control.epoch) return undefined;
    if (message.type === 'audit-frame-snapshot') {
      reveal.register(documentToken);
      return Promise.resolve(snapshot());
    }
    if (message.type === 'audit-frame-clear-selection') {
      session.clearSelection();
      return Promise.resolve(true);
    }
    if (message.type === 'audit-frame-select' && message.documentToken === documentToken && typeof message.resultId === 'string') {
      if (message.part !== undefined && message.part !== 0 && message.part !== 1) return undefined;
      reveal.reveal();
      return session.selectResult(message.resultId, message.part === 1 ? 1 : 0);
    }
    if (message.type === 'audit-frame-fix' || message.type === 'audit-frame-undo') {
      if (!control.active || message.revision !== control.revision || message.documentToken !== documentToken || invalidated) {
        return Promise.resolve({ ok: false, message: 'Le document de cette iframe a changé ou son suivi est arrêté.' });
      }
      if (message.type === 'audit-frame-fix' && typeof message.resultId === 'string') return session.correctResult(message.resultId);
      if (message.type === 'audit-frame-undo' && typeof message.undoId === 'string') return session.undoCorrection(message.undoId);
    }
    return undefined;
  };
  browser.runtime.onMessage.addListener(onMessage);
  onInvalidated(() => {
    invalidated = true;
    browser.runtime.onMessage.removeListener(onMessage);
    session.destroy();
  });
}
