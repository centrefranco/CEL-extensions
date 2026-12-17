import { browser } from 'wxt/browser';
import { isFrameControl, record } from './protocol';
import { editorFrameOnly, isEditorFrame, isMediaFrameUrl, readFrameSource, withoutMediaFrames } from './scope';

interface Sender {
  id?: string;
  tab?: { id?: number | undefined };
  frameId?: number;
  documentId?: string;
  url?: string;
}

const commands = new Set(['audit-frame-control', 'audit-frame-snapshot', 'audit-frame-select', 'audit-frame-clear-selection', 'audit-frame-stop', 'audit-frame-fix', 'audit-frame-undo']);

export function installFrameBroker(): void {
  const injections = new Map<string, Promise<{ documentToken: string } | null>>();
  const revisions = new Map<string, number>();
  const notify = (tabId: number, message: Record<string, unknown>) => browser.tabs.sendMessage(tabId, message, { frameId: 0 }).catch(() => undefined);

  const currentTop = async (sender: Sender): Promise<boolean> => {
    if (sender.tab?.id === undefined || sender.frameId !== 0) return false;
    const current = await browser.webNavigation.getFrame({ tabId: sender.tab.id, frameId: 0 }).catch(() => null);
    if (!current) return false;
    if (sender.documentId && current.documentId) return sender.documentId === current.documentId;
    return !sender.url || current.url.split('#')[0] === sender.url.split('#')[0];
  };

  const ensureWorker = (tabId: number, frameId: number): Promise<{ documentToken: string } | null> => {
    const key = `${tabId}:${frameId}`;
    const existing = injections.get(key);
    if (existing) return existing;
    const probe = async () => {
      const value: unknown = await browser.tabs.sendMessage(tabId, { type: 'audit-frame-probe' }, { frameId });
      return record(value) && typeof value.documentToken === 'string' ? { documentToken: value.documentToken } : null;
    };
    const task = (async () => {
      try {
        const existing = await probe();
        if (existing) return existing;
      } catch { /* Aucun script n’écoute dans ce cadre. */ }
      try {
        const injected = await browser.scripting.executeScript({ target: { tabId, frameIds: [frameId] }, files: ['/content-scripts/audit.js'] });
        return injected.some(item => item.result === true) ? await probe() : null;
      } catch { return null; }
    })();
    injections.set(key, task);
    const cleanup = () => { if (injections.get(key) === task) injections.delete(key); };
    void task.then(cleanup, cleanup);
    return task;
  };

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id !== browser.runtime.id || sender.tab?.id === undefined || !record(message)) return undefined;
    const tabId = sender.tab.id;
    if (message.type === 'audit-frame-changed' && sender.frameId !== undefined && sender.frameId > 0) {
      void notify(tabId, { type: 'audit-frame-changed', frameId: sender.frameId });
      return undefined;
    }
    if (message.type === 'audit-frames-changed' && sender.frameId !== undefined && sender.frameId > 0) {
      void notify(tabId, { type: 'audit-frames-changed' });
      return undefined;
    }
    if (sender.frameId !== 0) return undefined;
    if (message.type === 'audit-frame-list') return (async () => {
      if (!await currentTop(sender)) return null;
      const allFrames = await browser.webNavigation.getAllFrames({ tabId }) ?? [];
      let frames = message.excludeMediaFrames === true ? withoutMediaFrames(allFrames) : allFrames;
      if (message.excludeMediaFrames === true) {
        // Installer uniquement le relais dans les parents avant de demander le src de leurs enfants.
        // Aucun contrôle n'est lancé par ensureWorker.
        const parents = new Set(frames.filter(frame => frame.frameId > 0 && frame.parentFrameId > 0).map(frame => frame.parentFrameId));
        await Promise.all([...parents].map(frameId => ensureWorker(tabId, frameId)));
        const sources = await Promise.all(frames.filter(frame => frame.frameId > 0).map(async frame => {
          try {
            const results = await browser.scripting.executeScript({
              target: { tabId, frameIds: [frame.frameId] }, func: readFrameSource, args: [browser.runtime.id],
            });
            return results.some(item => typeof item.result === 'string' && isMediaFrameUrl(item.result)) ? frame.frameId : null;
          } catch { return null; }
        }));
        frames = withoutMediaFrames(frames, new Set(sources.filter((id): id is number => id !== null)));
      }
      const top = await browser.webNavigation.getFrame({ tabId, frameId: 0 });
      if (top && editorFrameOnly(top.url)) {
        const candidates = frames?.filter(frame => frame.frameId > 0 && frame.parentFrameId === 0) ?? [];
        if (!candidates.length) return [];
        const matches = await Promise.all(candidates.map(async frame => {
          try {
            const results = await browser.scripting.executeScript({
              target: { tabId, frameIds: [frame.frameId] }, func: isEditorFrame, args: [browser.runtime.id],
            });
            return results.some(item => item.result === true) ? frame.frameId : null;
          } catch { return null; }
        }));
        const allowed = new Set(matches);
        return candidates.filter(frame => allowed.has(frame.frameId)).map(({ frameId, parentFrameId }) => ({ frameId, parentFrameId }));
      }
      return frames?.filter(frame => frame.frameId > 0).map(({ frameId, parentFrameId }) => ({ frameId, parentFrameId })) ?? [];
    })();
    if (message.type === 'audit-frame-call' && typeof message.frameId === 'number' && Number.isSafeInteger(message.frameId)
      && message.frameId > 0 && record(message.command) && typeof message.command.type === 'string' && commands.has(message.command.type)) {
      const { frameId, command } = message;
      return (async () => {
        if (!await currentTop(sender)) return null;
        const control = command.type === 'audit-frame-control' && isFrameControl(command.control) ? command.control : null;
        const epoch = control?.epoch ?? (typeof command.epoch === 'string' ? command.epoch : null);
        const revision = control?.revision ?? (typeof command.revision === 'number' ? command.revision : null);
        const key = `${tabId}:${sender.documentId ?? sender.url ?? 'top'}:${epoch}:${frameId}`;
        if (epoch && revision !== null && (control || command.type === 'audit-frame-stop')) revisions.set(key, Math.max(revisions.get(key) ?? -1, revision));
        let worker: { documentToken: string } | null = null;
        if (control) {
          const original = await browser.webNavigation.getFrame({ tabId, frameId }).catch(() => null);
          if (control.excludeMediaFrames === true && original && isMediaFrameUrl(original.url)) return null;
          worker = await ensureWorker(tabId, frameId);
          const current = await browser.webNavigation.getFrame({ tabId, frameId }).catch(() => null);
          if (!worker || !original || !current || (original.documentId && current.documentId
            ? original.documentId !== current.documentId : original.url !== current.url) || (revisions.get(key) ?? -1) > control.revision) return null;
        } else if (command.type === 'audit-frame-control') return null;
        if (command.type === 'audit-frame-stop') await injections.get(`${tabId}:${frameId}`)?.catch(() => null);
        if (!await currentTop(sender)) return null;
        if (control && (revisions.get(key) ?? -1) > control.revision) return null;
        return browser.tabs.sendMessage(tabId, worker ? { ...command, documentToken: worker.documentToken } : command, { frameId }).catch(() => null);
      })();
    }
    return undefined;
  });

  browser.webNavigation.onCommitted.addListener(details => {
    if (details.frameId === 0) for (const key of revisions.keys()) if (key.startsWith(`${details.tabId}:`)) revisions.delete(key);
    if (details.frameId > 0) void notify(details.tabId, { type: 'audit-frame-navigation', frameId: details.frameId });
  });
  browser.webNavigation.onCompleted.addListener(details => {
    if (details.frameId > 0) void notify(details.tabId, { type: 'audit-frames-changed' });
  });
  browser.tabs.onRemoved.addListener(tabId => {
    for (const key of revisions.keys()) if (key.startsWith(`${tabId}:`)) revisions.delete(key);
  });
}
