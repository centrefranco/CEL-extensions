import { beforeEach, describe, expect, it, vi } from 'vitest';
import background from '../../src/entrypoints/background';

interface Sender { id?: string; tab?: { id: number }; frameId?: number; url?: string }
type MessageListener = (message: unknown, sender: Sender) => unknown;

const mocks = vi.hoisted(() => {
  const stored: Record<string, unknown> = {};
  const local: Record<string, unknown> = {};
  return {
    stored,
    local,
    localGet: vi.fn(async (key: string) => ({ [key]: local[key] })),
    localSet: vi.fn(async (values: Record<string, unknown>) => { Object.assign(local, values); }),
    clicked: vi.fn<(listener: (tab: { id?: number }) => void) => void>(),
    message: vi.fn<(listener: MessageListener) => void>(),
    updated: vi.fn<(listener: (tabId: number, change: { status: string }) => void) => void>(),
    removed: vi.fn<(listener: (tabId: number) => void) => void>(),
    get: vi.fn(async (key: string) => ({ [key]: stored[key] })),
    set: vi.fn(async (values: Record<string, unknown>) => { Object.assign(stored, values); }),
    remove: vi.fn(async (keys: string | string[]) => { for (const key of typeof keys === 'string' ? [keys] : keys) delete stored[key]; }),
    send: vi.fn<(tabId: number, message: unknown, options: unknown) => Promise<unknown>>(),
    inject: vi.fn<() => Promise<Array<{ result: boolean }>>>(),
    badge: vi.fn(async (_options: unknown) => {}),
    requestAccess: vi.fn<() => Promise<boolean>>(),
  };
});

vi.mock('wxt/browser', () => ({
  browser: {
    runtime: { id: 'extension', getURL: (path: string) => `chrome-extension://extension${path}`, onMessage: { addListener: mocks.message } },
    storage: { session: { get: mocks.get, set: mocks.set, remove: mocks.remove }, local: { get: mocks.localGet, set: mocks.localSet } },
    permissions: { request: mocks.requestAccess },
    action: {
      onClicked: { addListener: mocks.clicked },
      setBadgeText: mocks.badge,
      setBadgeBackgroundColor: vi.fn(async () => {}),
      setTitle: vi.fn(async () => {}),
      setPopup: vi.fn(async () => {}),
    },
    tabs: {
      sendMessage: mocks.send,
      onUpdated: { addListener: mocks.updated },
      onRemoved: { addListener: mocks.removed },
    },
    scripting: { executeScript: mocks.inject },
    webNavigation: {
      getFrame: vi.fn(), getAllFrames: vi.fn(),
      onCommitted: { addListener: vi.fn() }, onCompleted: { addListener: vi.fn() },
    },
  },
}));

const extension = { id: 'extension' };
const content = (id = 7): Sender => ({ ...extension, tab: { id }, frameId: 0 });
const message = (value: unknown, sender: Sender = extension) => mocks.message.mock.lastCall![0](value, sender);
const activate = (id = 7) => message({ type: 'retry-activation', tabId: id });
const state = (id = 7) => message({ type: 'get-audit-state' }, content(id));
const update = (status: string, id = 7) => mocks.updated.mock.lastCall![0](id, { status });

beforeEach(() => {
  vi.clearAllMocks();
  for (const key of Object.keys(mocks.stored)) delete mocks.stored[key];
  for (const key of Object.keys(mocks.local)) delete mocks.local[key];
  mocks.send.mockReset().mockRejectedValue(new Error('Aucun script injecté'));
  mocks.inject.mockReset().mockResolvedValue([{ result: true }]);
  mocks.requestAccess.mockReset().mockResolvedValue(true);
  background.main();
});

describe('activation conservée dans l’onglet', () => {
  it('mémorise l’exclusion des iframes sans activer les onglets et préserve les choix existants', async () => {
    const get = (id = 7) => message({ type: 'get-audit-exclude-media-frames' }, content(id));
    expect(await get()).toBe(false);
    expect(await get(8)).toBe(false);
    expect(message({ type: 'set-audit-exclude-media-frames', enabled: 'oui' }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-exclude-media-frames', enabled: true }, { ...content(), frameId: 1 })).toBeUndefined();
    await message({ type: 'set-audit-exclude-media-frames', enabled: true }, content());
    background.main();
    expect(await get()).toBe(true);
    expect(await get(8)).toBe(false);
    expect(await get(9)).toBe(true);
    expect(await state()).toBeNull();
    for (const key of Object.keys(mocks.stored)) delete mocks.stored[key];
    expect(await get(10)).toBe(true);
    expect(mocks.local['audit-preferences']).toMatchObject({ excludeMediaFrames: true });
    mocks.removed.mock.lastCall![0](10);
    await state(10);
    expect(mocks.stored).not.toHaveProperty('audit-exclude-media-frames:10');
  });

  it('ignore l’ancienne préférence de périmètre et ne la réenregistre pas', async () => {
    mocks.local['audit-preferences'] = { version: 1, filters: { typography: true, images: true }, autoScan: true, showImageAlts: false, showHeadingLevels: false, showTabOrder: false, frontEnd: false };
    expect(message({ type: 'set-audit-front-end', enabled: false }, content())).toBeUndefined();
    await message({ type: 'set-audit-auto-scan', enabled: false }, content());
    expect(mocks.local['audit-preferences']).toEqual({ version: 1, filters: { typography: true, images: true }, autoScan: false, showImageAlts: false, showHeadingLevels: false, showTabOrder: false, excludeMediaFrames: false });
  });

  it('garde le mode des onglets existants et mémorise le dernier choix pour les nouveaux', async () => {
    const get = (id = 7) => message({ type: 'get-audit-auto-scan' }, content(id));
    expect(await get()).toBe(true);
    expect(await get(8)).toBe(true);
    expect(message({ type: 'set-audit-auto-scan', enabled: 'non' }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-auto-scan', enabled: false }, { ...content(), frameId: 1 })).toBeUndefined();
    await message({ type: 'set-audit-auto-scan', enabled: false }, content());
    await message({ type: 'set-audit-active', active: false }, content());
    background.main();
    expect(await get()).toBe(false);
    expect(await get(8)).toBe(true);
    expect(await get(9)).toBe(false);
    expect(await state()).toBeNull();
    mocks.removed.mock.lastCall![0](7);
    expect(await get()).toBe(false);
    expect(mocks.local['audit-preferences']).toEqual({ version: 1, autoScan: false, filters: { typography: true, images: true }, showImageAlts: false, showHeadingLevels: false, showTabOrder: false, excludeMediaFrames: false });
  });

  it('conserve les filtres par onglet, même après arrêt et redémarrage du worker', async () => {
    expect(await message({ type: 'get-audit-filters' }, content())).toEqual({ typography: true, images: true });
    expect(await message({ type: 'get-audit-filters' }, content(8))).toEqual({ typography: true, images: true });
    await activate();
    await message({ type: 'set-audit-filters', filters: { typography: false, images: false } }, content());
    await message({ type: 'set-audit-active', active: false }, content());
    background.main();
    expect(await message({ type: 'get-audit-filters' }, content())).toEqual({ typography: false, images: false });
    expect(await message({ type: 'get-audit-filters' }, content(8))).toEqual({ typography: true, images: true });
    update('complete');
    expect(await state()).toBeNull();
    expect(mocks.inject).toHaveBeenCalledTimes(1);
    mocks.removed.mock.lastCall![0](7);
    expect(await message({ type: 'get-audit-filters' }, content())).toEqual({ typography: false, images: false });
    expect(mocks.local['audit-preferences']).toEqual({ version: 1, autoScan: true, filters: { typography: false, images: false }, showImageAlts: false, showHeadingLevels: false, showTabOrder: false, excludeMediaFrames: false });
  });

  it('restaure les règles et le rescan après une nouvelle session sans réactiver les onglets', async () => {
    const filters = { typography: true, images: true, structure: false, rules: { FR_NBSP_Y: false, FR_NBSP_COLON: false } };
    await Promise.all([
      message({ type: 'set-audit-filters', filters }, content(7)),
      message({ type: 'set-audit-auto-scan', enabled: false }, content(8)),
    ]);
    for (const key of Object.keys(mocks.stored)) delete mocks.stored[key];
    background.main();
    expect(await message({ type: 'get-audit-filters' }, content(9))).toEqual(filters);
    expect(await message({ type: 'get-audit-auto-scan' }, content(9))).toBe(false);
    expect(await state(9)).toBeNull();
    expect(mocks.local).toEqual({ 'audit-preferences': { version: 1, filters, autoScan: false, showImageAlts: false, showHeadingLevels: false, showTabOrder: false, excludeMediaFrames: false } });
  });

  it('conserve l’outil alt par onglet et entre sessions sans activer les onglets', async () => {
    const get = (id = 7) => message({ type: 'get-audit-image-alts' }, content(id));
    expect(await get()).toBe(false);
    expect(await get(8)).toBe(false);
    expect(message({ type: 'set-audit-image-alts', enabled: 'oui' }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-image-alts', enabled: true }, { ...content(), frameId: 1 })).toBeUndefined();
    await message({ type: 'set-audit-image-alts', enabled: true }, content());
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-active', active: false }, content());
    await message({ type: 'set-audit-image-alts', enabled: true }, content());
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-auto-scan', enabled: false }, content(8));
    background.main();
    expect(await get()).toBe(true);
    expect(await get(8)).toBe(false);
    for (const key of Object.keys(mocks.stored)) delete mocks.stored[key];
    expect(await get(9)).toBe(true);
    expect(await state(9)).toBeNull();
    expect(mocks.local['audit-preferences']).toEqual({ version: 1, autoScan: false,
      filters: { typography: true, images: true }, showImageAlts: true, showHeadingLevels: false, showTabOrder: false, excludeMediaFrames: false });
  });

  it('conserve les niveaux de titres par onglet et entre sessions sans activer les onglets', async () => {
    const get = (id = 7) => message({ type: 'get-audit-heading-levels' }, content(id));
    expect(await get()).toBe(false);
    expect(await get(8)).toBe(false);
    expect(message({ type: 'set-audit-heading-levels', enabled: 'oui' }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-heading-levels', enabled: true }, { ...content(), frameId: 1 })).toBeUndefined();
    await message({ type: 'set-audit-heading-levels', enabled: true }, content());
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-active', active: false }, content());
    await message({ type: 'set-audit-heading-levels', enabled: true }, content());
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-auto-scan', enabled: false }, content(8));
    background.main();
    expect(await get()).toBe(true);
    expect(await get(8)).toBe(false);
    for (const key of Object.keys(mocks.stored)) delete mocks.stored[key];
    expect(await get(9)).toBe(true);
    expect(await state(9)).toBeNull();
    expect(mocks.local['audit-preferences']).toEqual({ version: 1, autoScan: false,
      filters: { typography: true, images: true }, showImageAlts: false, showHeadingLevels: true, showTabOrder: false, excludeMediaFrames: false });
  });

  it('conserve l’ordre de tabulation par onglet et entre sessions sans activer les onglets', async () => {
    const get = (id = 7) => message({ type: 'get-audit-tab-order' }, content(id));
    expect(await get()).toBe(false);
    expect(await get(8)).toBe(false);
    expect(message({ type: 'set-audit-tab-order', enabled: 'oui' }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-tab-order', enabled: true }, { ...content(), frameId: 1 })).toBeUndefined();
    await message({ type: 'set-audit-tab-order', enabled: true }, content());
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-active', active: false }, content());
    await message({ type: 'set-audit-tab-order', enabled: true }, content());
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-auto-scan', enabled: false }, content(8));
    background.main();
    expect(await get()).toBe(true);
    expect(await get(8)).toBe(false);
    for (const key of Object.keys(mocks.stored)) delete mocks.stored[key];
    expect(await get(9)).toBe(true);
    expect(await state(9)).toBeNull();
    expect(mocks.local['audit-preferences']).toEqual({ version: 1, autoScan: false,
      filters: { typography: true, images: true }, showImageAlts: false, showHeadingLevels: false, showTabOrder: true, excludeMediaFrames: false });
  });

  it('reprend les anciens filtres de session et ignore les préférences locales incompatibles', async () => {
    mocks.local['audit-preferences'] = { version: 999, filters: { typography: false, images: false }, autoScan: false };
    mocks.stored['audit-filters:7'] = { typography: false, images: true };
    expect(await message({ type: 'get-audit-filters' }, content())).toEqual({ typography: false, images: true });
    expect(await message({ type: 'get-audit-filters' }, content(8))).toEqual({ typography: true, images: true });
    expect(await message({ type: 'get-audit-auto-scan' }, content(8))).toBe(true);
  });

  it('ignore les filtres mal formés ou envoyés par un sous-cadre', async () => {
    expect(message({ type: 'set-audit-filters', filters: { typography: false } }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-filters', filters: { typography: 'non', images: false } }, content())).toBeUndefined();
    expect(message({ type: 'set-audit-filters', filters: { typography: false, images: false } }, { ...content(), frameId: 1 })).toBeUndefined();
    expect(await message({ type: 'get-audit-filters' }, content())).toEqual({ typography: true, images: true });
  });

  it('demande l’accès aux sites directement dans le clic, avant toute opération asynchrone', async () => {
    let grant!: (value: boolean) => void;
    mocks.requestAccess.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
    mocks.clicked.mock.lastCall![0]({ id: 7 });
    expect(mocks.requestAccess).toHaveBeenCalledWith({ origins: ['http://*/*', 'https://*/*'] });
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.inject).not.toHaveBeenCalled();
    grant(true);
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(1));
    expect(await state()).toEqual({ analyzing: false });
  });

  it.each(['denied', 'error'] as const)('permet encore l’activation ponctuelle si la demande est %s', async outcome => {
    if (outcome === 'denied') mocks.requestAccess.mockResolvedValueOnce(false);
    else mocks.requestAccess.mockRejectedValueOnce(new Error('Demande indisponible'));
    mocks.clicked.mock.lastCall![0]({ id: 7 });
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(1));
  });

  it('réinjecte après navigation en gardant le suivi demandé', async () => {
    expect(await activate()).toBe(true);
    expect(await state()).toEqual({ analyzing: false });
    await message({ type: 'set-audit-active', active: true }, content());
    update('loading');
    update('complete');
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(2));
    expect(await state()).toEqual({ analyzing: true });
    expect(mocks.send.mock.lastCall?.[1]).toEqual({ type: 'resume-audit' });
  });

  it('ne démarre pas sur un onglet qui n’a pas été activé', async () => {
    update('loading');
    update('complete');
    expect(await state()).toBeNull();
    expect(mocks.inject).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('honore un clic pendant le contrôle automatique d’un onglet inactif', async () => {
    update('complete');
    expect(await activate()).toBe(true);
    expect(await state()).toEqual({ analyzing: false });
    expect(mocks.inject).toHaveBeenCalledTimes(1);
  });

  it('permet de réessayer depuis une page de l’extension ouverte dans un onglet', async () => {
    const sender = { ...content(8), url: 'chrome-extension://extension/activation-error.html?tabId=7' };
    expect(await message({ type: 'retry-activation', tabId: 7 }, sender)).toBe(true);
    expect(await state()).toEqual({ analyzing: false });
    expect(await state(8)).toBeNull();
  });

  it('réutilise le script existant sans perdre la session ni ouvrir le panneau automatiquement', async () => {
    mocks.send.mockResolvedValue(true);
    await activate();
    expect(mocks.send.mock.lastCall?.[1]).toEqual({ type: 'open-audit' });
    update('complete');
    await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2));
    expect(mocks.send.mock.lastCall?.[1]).toEqual({ type: 'resume-audit' });
    expect(mocks.inject).not.toHaveBeenCalled();
  });

  it('retrouve l’état après redémarrage du worker', async () => {
    await activate();
    await message({ type: 'set-audit-active', active: true }, content());
    background.main();
    update('complete');
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(2));
    expect(await state()).toEqual({ analyzing: true });
  });

  it('désactive la reprise lors d’un arrêt et isole les autres onglets', async () => {
    await activate();
    await activate(8);
    await message({ type: 'set-audit-active', active: true }, content(8));
    await message({ type: 'set-audit-active', active: false }, content());
    expect(await state()).toBeNull();
    expect(await state(8)).toEqual({ analyzing: true });
    update('loading');
    update('complete');
    await state();
    expect(mocks.inject).toHaveBeenCalledTimes(2);
  });

  it('sérialise des commandes Analyser, Arrêter et Analyser très rapprochées', async () => {
    await Promise.all([
      message({ type: 'set-audit-active', active: true }, content()),
      message({ type: 'set-audit-active', active: false }, content()),
      message({ type: 'set-audit-active', active: true }, content()),
    ]);
    expect(await state()).toEqual({ analyzing: true });
  });

  it('efface l’état à la fermeture de l’onglet', async () => {
    await activate();
    mocks.removed.mock.lastCall![0](7);
    expect(await state()).toBeNull();
    expect(mocks.stored).toEqual({});
  });

  it('ignore les commandes des sous-cadres ou d’un autre émetteur', async () => {
    expect(message({ type: 'set-audit-active', active: true }, { ...content(), frameId: 1 })).toBeUndefined();
    expect(message({ type: 'set-audit-active', active: true }, { ...content(), id: 'autre' })).toBeUndefined();
    expect(message({ type: 'retry-activation', tabId: 8 }, content())).toBeUndefined();
    expect(await state()).toBeNull();
    expect(await state(8)).toBeNull();
  });

  it('ignore une injection ancienne si une navigation commence entre-temps', async () => {
    let finish!: (value: Array<{ result: boolean }>) => void;
    mocks.inject.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const first = activate();
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(1));
    update('loading');
    const badgesAfterNavigation = mocks.badge.mock.calls.length;
    finish([{ result: true }]);
    expect(await first).toBe(false);
    expect(mocks.badge).toHaveBeenCalledTimes(badgesAfterNavigation);
    update('complete');
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(2));
  });
});
