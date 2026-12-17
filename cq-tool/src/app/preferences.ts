import { browser } from 'wxt/browser';
import type { AuditFilters } from '../core/types';
import { readFilters } from '../core/filters';

export const PREFERENCES_KEY = 'audit-preferences';
interface Preferences { version: 1; filters: AuditFilters; autoScan: boolean; excludeMediaFrames: boolean; showImageAlts: boolean; showHeadingLevels: boolean; showTabOrder: boolean }

/** Aucun texte, résultat, site ou état d’activation n’est conservé entre sessions. */
export function createPreferencesStore() {
  let pending: Promise<unknown> = Promise.resolve();
  const read = async (): Promise<Preferences> => {
    const value: unknown = (await browser.storage.local.get(PREFERENCES_KEY))[PREFERENCES_KEY];
    if (typeof value !== 'object' || value === null || !('version' in value) || value.version !== 1) {
      return { version: 1, filters: readFilters(null), autoScan: true, excludeMediaFrames: false, showImageAlts: false, showHeadingLevels: false, showTabOrder: false };
    }
    return {
      version: 1,
      filters: readFilters('filters' in value ? value.filters : null),
      autoScan: !('autoScan' in value) || value.autoScan !== false,
      excludeMediaFrames: 'excludeMediaFrames' in value && value.excludeMediaFrames === true,
      showImageAlts: 'showImageAlts' in value && value.showImageAlts === true,
      showHeadingLevels: 'showHeadingLevels' in value && value.showHeadingLevels === true,
      showTabOrder: 'showTabOrder' in value && value.showTabOrder === true,
    };
  };
  const serialize = <T>(operation: () => Promise<T>): Promise<T> => {
    const task = pending.catch(() => undefined).then(operation);
    pending = task;
    return task;
  };
  return {
    read: () => serialize(read),
    update: (change: Partial<Pick<Preferences, 'filters' | 'autoScan' | 'excludeMediaFrames' | 'showImageAlts' | 'showHeadingLevels' | 'showTabOrder'>>) => serialize(async () => {
      const current = await read();
      await browser.storage.local.set({ [PREFERENCES_KEY]: {
        version: 1,
        filters: readFilters(change.filters ?? current.filters),
        autoScan: change.autoScan ?? current.autoScan,
        excludeMediaFrames: change.excludeMediaFrames ?? current.excludeMediaFrames,
        showImageAlts: change.showImageAlts ?? current.showImageAlts,
        showHeadingLevels: change.showHeadingLevels ?? current.showHeadingLevels,
        showTabOrder: change.showTabOrder ?? current.showTabOrder,
      } });
    }),
  };
}
