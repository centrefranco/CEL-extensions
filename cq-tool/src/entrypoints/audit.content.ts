import { defineContentScript } from 'wxt/utils/define-content-script';
import { browser } from 'wxt/browser';
import { startAudit } from '../app/session';
import { readFilters } from '../core/filters';
import { FrameCoordinator } from '../frames/coordinator';
import { startFrameWorker } from '../frames/worker';
import { installFrameReveal } from '../frames/reveal';
import { editorFrameOnly } from '../frames/scope';

export default defineContentScript({
  registration: 'runtime',
  async main(ctx) {
    if (!['text/html', 'application/xhtml+xml'].includes(document.contentType)) return false;
    const reveal = installFrameReveal(window, browser.runtime.id);
    ctx.onInvalidated(reveal.destroy);
    if (window !== window.top) {
      startFrameWorker(callback => ctx.onInvalidated(callback), reveal);
      return true;
    }
    let revision = 0;
    let filtersRevision = 0;
    let autoScanRevision = 0;
    let excludeMediaFramesRevision = 0;
    let imageAltsRevision = 0;
    let headingLevelsRevision = 0;
    let tabOrderRevision = 0;
    let invalidated = false;
    let frames: FrameCoordinator;
    const session = startAudit(active => {
      revision++;
      void browser.runtime.sendMessage({ type: 'set-audit-active', active }).catch(() => undefined);
    }, {
      scanDocument: !editorFrameOnly(document.URL),
      onExcludeMediaFramesChanged: enabled => {
        excludeMediaFramesRevision++;
        void browser.runtime.sendMessage({ type: 'set-audit-exclude-media-frames', enabled }).catch(() => undefined);
        frames.setExcludeMediaFrames(enabled);
      },
      onFiltersChanged: filters => {
        filtersRevision++;
        void browser.runtime.sendMessage({ type: 'set-audit-filters', filters }).catch(() => undefined);
        frames.configure(filters, session.getSnapshot().autoScan);
      },
      onAutoScanChanged: enabled => {
        autoScanRevision++;
        void browser.runtime.sendMessage({ type: 'set-audit-auto-scan', enabled }).catch(() => undefined);
        frames.configure(session.getSnapshot().filters, enabled);
      },
      onImageAltsChanged: enabled => {
        imageAltsRevision++;
        void browser.runtime.sendMessage({ type: 'set-audit-image-alts', enabled }).catch(() => undefined);
        frames.configure(session.getSnapshot().filters, session.getSnapshot().autoScan, enabled);
      },
      onHeadingLevelsChanged: enabled => {
        headingLevelsRevision++;
        void browser.runtime.sendMessage({ type: 'set-audit-heading-levels', enabled }).catch(() => undefined);
        frames.configure(session.getSnapshot().filters, session.getSnapshot().autoScan, session.getSnapshot().showImageAlts === true, enabled);
      },
      onTabOrderChanged: enabled => {
        tabOrderRevision++;
        void browser.runtime.sendMessage({ type: 'set-audit-tab-order', enabled }).catch(() => undefined);
        frames.configure(session.getSnapshot().filters, session.getSnapshot().autoScan, session.getSnapshot().showImageAlts === true, session.getSnapshot().showHeadingLevels === true, enabled);
      },
      onAnalyze: () => frames.analyze(),
      onStop: () => frames?.stop(),
      onFramesChanged: () => { void frames.refresh(); },
      onSelectFrame: (target, part) => frames.select(target, part),
      onFixFrame: target => frames.edit(target),
      onUndoFrame: (target, undoId) => frames.edit(target, undoId),
      onClearFrameSelection: () => frames.clearSelection(),
    });
    frames = new FrameCoordinator((entries, limitations, pending) => session.setFrames(entries, limitations, pending));
    reveal.onChanged(() => frames.setVisibility(reveal.visibility()));
    const restore = async () => {
      const current = ++revision;
      const currentFilters = filtersRevision;
      const currentAutoScan = autoScanRevision;
      const currentExcludeMediaFrames = excludeMediaFramesRevision;
      const currentImageAlts = imageAltsRevision;
      const currentHeadingLevels = headingLevelsRevision;
      const currentTabOrder = tabOrderRevision;
      const [state, filters, autoScan, imageAlts, headingLevels, tabOrder, excludeMediaFrames]: unknown[] = await Promise.all([
        browser.runtime.sendMessage({ type: 'get-audit-state' }),
        browser.runtime.sendMessage({ type: 'get-audit-filters' }),
        browser.runtime.sendMessage({ type: 'get-audit-auto-scan' }),
        browser.runtime.sendMessage({ type: 'get-audit-image-alts' }),
        browser.runtime.sendMessage({ type: 'get-audit-heading-levels' }),
        browser.runtime.sendMessage({ type: 'get-audit-tab-order' }),
        browser.runtime.sendMessage({ type: 'get-audit-exclude-media-frames' }),
      ]);
      if (invalidated || current !== revision) return;
      if (currentFilters === filtersRevision) session.setFilters(readFilters(filters), false);
      if (currentAutoScan === autoScanRevision) session.setAutoScan(autoScan !== false, false);
      if (currentExcludeMediaFrames === excludeMediaFramesRevision) session.setExcludeMediaFrames(excludeMediaFrames === true, false);
      if (currentImageAlts === imageAltsRevision) session.setImageAlts(imageAlts === true, false);
      if (currentHeadingLevels === headingLevelsRevision) session.setHeadingLevels(headingLevels === true, false);
      if (currentTabOrder === tabOrderRevision) session.setTabOrder(tabOrder === true, false);
      frames.setExcludeMediaFrames(session.getSnapshot().excludeMediaFrames === true);
      frames.configure(session.getSnapshot().filters, session.getSnapshot().autoScan, session.getSnapshot().showImageAlts === true, session.getSnapshot().showHeadingLevels === true, session.getSnapshot().showTabOrder === true);
      session.resume(typeof state === 'object' && state !== null && 'analyzing' in state && typeof state.analyzing === 'boolean'
        ? state.analyzing : null);
    };
    const onMessage = (message: unknown, sender: { id?: string }) => {
      if (sender.id !== browser.runtime.id || typeof message !== 'object' || message === null) return undefined;
      if ('type' in message && message.type === 'audit-frame-changed' && 'frameId' in message && typeof message.frameId === 'number') {
        frames.changed(message.frameId);
        return undefined;
      }
      if ('type' in message && message.type === 'audit-frame-navigation' && 'frameId' in message && typeof message.frameId === 'number') {
        frames.navigated(message.frameId);
        return undefined;
      }
      if ('type' in message && message.type === 'audit-frames-changed') {
        void frames.refresh();
        return undefined;
      }
      if (!('type' in message) || !['open-audit', 'resume-audit'].includes(String(message.type))) return undefined;
      return restore().then(() => {
        if (message.type === 'open-audit') session.open();
        return true;
      });
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void restore().catch(() => undefined);
    };
    browser.runtime.onMessage.addListener(onMessage);
    window.addEventListener('pageshow', onPageShow);
    ctx.onInvalidated(() => {
      invalidated = true;
      browser.runtime.onMessage.removeListener(onMessage);
      window.removeEventListener('pageshow', onPageShow);
      session.destroy();
    });
    await restore();
    return true;
  },
});
