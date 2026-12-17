import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { requestPageAccess } from '../app/page-access';
import { readFilters } from '../core/filters';
import { installFrameBroker } from '../frames/broker';
import { createPreferencesStore } from '../app/preferences';

const title = 'Vérifier cette page';
const activationMessage = 'Le navigateur protège certaines pages, dont ses réglages et sa boutique d’extensions. Pour une URL file://, vérifiez l’autorisation d’accès aux fichiers locaux.';

interface TabState { analyzing: boolean }

export default defineBackground(() => {
  installFrameBroker();
  const preferences = createPreferencesStore();
  const pending = new Map<number, { task: Promise<boolean>; automatic: boolean }>();
  const generations = new Map<number, number>();
  const stateTasks = new Map<number, Promise<unknown>>();

  // Une clé par onglet évite les écrasements entre onglets. Le stockage de
  // session survit à la suspension du worker, sans conserver d’historique.
  const withState = <T>(tabId: number, operation: (key: string) => Promise<T>): Promise<T> => {
    const task = (stateTasks.get(tabId) ?? Promise.resolve()).catch(() => undefined)
      .then(() => operation(`audit-tab:${tabId}`));
    stateTasks.set(tabId, task);
    const cleanup = () => { if (stateTasks.get(tabId) === task) stateTasks.delete(tabId); };
    void task.then(cleanup, cleanup);
    return task;
  };

  const readState = async (key: string): Promise<TabState | null> => {
    const stored: unknown = (await browser.storage.session.get(key))[key];
    return typeof stored === 'object' && stored !== null && 'analyzing' in stored && typeof stored.analyzing === 'boolean'
      ? { analyzing: stored.analyzing } : null;
  };

  const clearError = async (tabId: number): Promise<void> => {
    await Promise.all([
      browser.action.setBadgeText({ tabId, text: '' }),
      browser.action.setTitle({ tabId, title }),
      browser.action.setPopup({ tabId, popup: '' }),
    ]);
  };

  const activate = (tabId: number, automatic = false): Promise<boolean> => {
    const existing = pending.get(tabId);
    if (existing) {
      // Un clic peut arriver pendant le contrôle automatique d’un onglet
      // inactif : il doit tout de même activer l’extension et ouvrir le panneau.
      if (!automatic && existing.automatic) return existing.task.then(() => activate(tabId));
      return existing.task;
    }
    const generation = generations.get(tabId) ?? 0;
    const task = (async () => {
      try {
        const enabled = await withState(tabId, async key => {
          const state = await readState(key);
          if ((generations.get(tabId) ?? 0) !== generation) return false;
          if (state) return true;
          if (automatic) return false;
          await browser.storage.session.set({ [key]: { analyzing: false } });
          return true;
        });
        if (!enabled || (generations.get(tabId) ?? 0) !== generation) return false;
        // WXT invalide l’ancien contexte lors d’une réinjection. Réutiliser
        // d’abord la session existante conserve son suivi et ses résultats.
        try {
          const opened: unknown = await browser.tabs.sendMessage(tabId, { type: automatic ? 'resume-audit' : 'open-audit' }, { frameId: 0 });
          if (opened === true) {
            if ((generations.get(tabId) ?? 0) !== generation) return false;
            await clearError(tabId);
            return true;
          }
        } catch {
          // Première activation : aucun script de l’extension n’écoute encore.
        }
        if ((generations.get(tabId) ?? 0) !== generation) return false;
        const injected = await browser.scripting.executeScript({
          target: { tabId },
          files: ['/content-scripts/audit.js'],
        });
        if (!injected.some(frame => frame.result === true)) throw new Error('Page incompatible ou activation interrompue');
        if ((generations.get(tabId) ?? 0) !== generation) return false;
        await clearError(tabId);
        return true;
      } catch {
        if ((generations.get(tabId) ?? 0) !== generation) return false;
        const query = new URLSearchParams({ message: activationMessage, tabId: String(tabId) });
        await Promise.all([
          browser.action.setBadgeText({ tabId, text: '!' }),
          browser.action.setBadgeBackgroundColor({ tabId, color: '#a4252c' }),
          browser.action.setTitle({ tabId, title: 'Impossible de vérifier cette page — ouvrir l’explication' }),
          browser.action.setPopup({ tabId, popup: `activation-error.html?${query}` }),
        ]).catch(() => undefined); // L’onglet peut avoir été fermé pendant l’activation.
        return false;
      }
    })();
    pending.set(tabId, { task, automatic });
    const cleanup = () => { if (pending.get(tabId)?.task === task) pending.delete(tabId); };
    void task.then(cleanup, cleanup);
    return task;
  };

  browser.action.onClicked.addListener(tab => {
    const tabId = tab.id;
    if (tabId === undefined) return;
    // Un rechargement/mise à jour Firefox peut conserver les nouvelles
    // autorisations d’hôte sans les accorder. activeTab masque ce manque
    // jusqu’à la navigation suivante : les demander lors du clic initial.
    void requestPageAccess().then(() => activate(tabId));
  });

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (sender.id !== browser.runtime.id || typeof message !== 'object' || message === null) return undefined;
    if (!('type' in message)) return undefined;
    if (message.type === 'retry-activation' && 'tabId' in message
      && (!sender.tab || sender.url?.startsWith(browser.runtime.getURL('/')))) {
      const tabId = message.tabId;
      if (typeof tabId !== 'number' || !Number.isSafeInteger(tabId) || tabId < 0) return undefined;
      return activate(tabId);
    }
    const tabId = sender.tab?.id;
    if (tabId === undefined || sender.frameId !== 0) return undefined;
    if (message.type === 'get-audit-state') return withState(tabId, readState);
    if (message.type === 'get-audit-exclude-media-frames') return withState(tabId, async () => {
      const key = `audit-exclude-media-frames:${tabId}`;
      const stored: unknown = (await browser.storage.session.get(key))[key];
      if (typeof stored === 'boolean') return stored;
      const enabled = (await preferences.read()).excludeMediaFrames;
      await browser.storage.session.set({ [key]: enabled });
      return enabled;
    });
    if (message.type === 'set-audit-exclude-media-frames' && 'enabled' in message && typeof message.enabled === 'boolean') {
      const enabled = message.enabled;
      return withState(tabId, async () => {
        await preferences.update({ excludeMediaFrames: enabled });
        await browser.storage.session.set({ [`audit-exclude-media-frames:${tabId}`]: enabled });
        return true;
      });
    }
    if (message.type === 'get-audit-image-alts') return withState(tabId, async () => {
      const key = `audit-image-alts:${tabId}`;
      const stored: unknown = (await browser.storage.session.get(key))[key];
      if (typeof stored === 'boolean') return stored;
      const enabled = (await preferences.read()).showImageAlts;
      await browser.storage.session.set({ [key]: enabled });
      return enabled;
    });
    if (message.type === 'set-audit-image-alts' && 'enabled' in message && typeof message.enabled === 'boolean') {
      const enabled = message.enabled;
      return withState(tabId, async key => {
        await preferences.update({ showImageAlts: enabled });
        // Activer l’outil après « Arrêter » réactive la reprise de l’interface, sans lancer les contrôles.
        const state = enabled ? await readState(key) : null;
        await browser.storage.session.set({ [`audit-image-alts:${tabId}`]: enabled,
          ...(enabled && !state ? { [key]: { analyzing: false } } : {}) });
        return true;
      });
    }
    if (message.type === 'get-audit-heading-levels') return withState(tabId, async () => {
      const key = `audit-heading-levels:${tabId}`;
      const stored: unknown = (await browser.storage.session.get(key))[key];
      if (typeof stored === 'boolean') return stored;
      const enabled = (await preferences.read()).showHeadingLevels;
      await browser.storage.session.set({ [key]: enabled });
      return enabled;
    });
    if (message.type === 'set-audit-heading-levels' && 'enabled' in message && typeof message.enabled === 'boolean') {
      const enabled = message.enabled;
      return withState(tabId, async key => {
        await preferences.update({ showHeadingLevels: enabled });
        // Activer l’outil après « Arrêter » réactive la reprise de l’interface, sans lancer les contrôles.
        const state = enabled ? await readState(key) : null;
        await browser.storage.session.set({ [`audit-heading-levels:${tabId}`]: enabled,
          ...(enabled && !state ? { [key]: { analyzing: false } } : {}) });
        return true;
      });
    }
    if (message.type === 'get-audit-tab-order') return withState(tabId, async () => {
      const key = `audit-tab-order:${tabId}`;
      const stored: unknown = (await browser.storage.session.get(key))[key];
      if (typeof stored === 'boolean') return stored;
      const enabled = (await preferences.read()).showTabOrder;
      await browser.storage.session.set({ [key]: enabled });
      return enabled;
    });
    if (message.type === 'set-audit-tab-order' && 'enabled' in message && typeof message.enabled === 'boolean') {
      const enabled = message.enabled;
      return withState(tabId, async key => {
        await preferences.update({ showTabOrder: enabled });
        // Activer l’outil après « Arrêter » réactive la reprise de l’interface, sans lancer les contrôles.
        const state = enabled ? await readState(key) : null;
        await browser.storage.session.set({ [`audit-tab-order:${tabId}`]: enabled,
          ...(enabled && !state ? { [key]: { analyzing: false } } : {}) });
        return true;
      });
    }
    if (message.type === 'get-audit-auto-scan') return withState(tabId, async () => {
      const key = `audit-auto-scan:${tabId}`;
      const stored: unknown = (await browser.storage.session.get(key))[key];
      if (typeof stored === 'boolean') return stored;
      const enabled = (await preferences.read()).autoScan;
      await browser.storage.session.set({ [key]: enabled });
      return enabled;
    });
    if (message.type === 'set-audit-auto-scan' && 'enabled' in message && typeof message.enabled === 'boolean') {
      const enabled = message.enabled;
      return withState(tabId, async () => {
        await preferences.update({ autoScan: enabled });
        await browser.storage.session.set({ [`audit-auto-scan:${tabId}`]: enabled });
        return true;
      });
    }
    if (message.type === 'get-audit-filters') return withState(tabId, async () => {
      const key = `audit-filters:${tabId}`;
      const stored: unknown = (await browser.storage.session.get(key))[key];
      if (stored !== undefined) return readFilters(stored);
      const filters = (await preferences.read()).filters;
      await browser.storage.session.set({ [key]: filters });
      return filters;
    });
    if (message.type === 'set-audit-filters' && 'filters' in message) {
      const filters = message.filters;
      if (typeof filters !== 'object' || filters === null || !('typography' in filters) || typeof filters.typography !== 'boolean'
        || !('images' in filters) || typeof filters.images !== 'boolean') return undefined;
      const saved = readFilters(filters);
      return withState(tabId, async () => {
        await preferences.update({ filters: saved });
        await browser.storage.session.set({ [`audit-filters:${tabId}`]: saved });
        return true;
      });
    }
    if (message.type === 'set-audit-active' && 'active' in message && typeof message.active === 'boolean') {
      const active = message.active;
      return withState(tabId, async key => {
        if (active) await browser.storage.session.set({ [key]: { analyzing: true } });
        else await browser.storage.session.remove(key);
        return true;
      });
    }
    return undefined;
  });

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'loading') {
      generations.set(tabId, (generations.get(tabId) ?? 0) + 1);
      pending.delete(tabId);
      void clearError(tabId).catch(() => undefined);
    } else if (changeInfo.status === 'complete') {
      void activate(tabId, true);
    }
  });

  browser.tabs.onRemoved.addListener(tabId => {
    generations.set(tabId, (generations.get(tabId) ?? 0) + 1);
    pending.delete(tabId);
    void withState(tabId, key => browser.storage.session.remove([key, `audit-filters:${tabId}`, `audit-auto-scan:${tabId}`, `audit-exclude-media-frames:${tabId}`, `audit-image-alts:${tabId}`, `audit-heading-levels:${tabId}`, `audit-tab-order:${tabId}`])).catch(() => undefined);
  });
});
