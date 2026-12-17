import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FrameCoordinator } from '../../src/frames/coordinator';
import { installFrameBroker } from '../../src/frames/broker';
import { frameSnapshot, isFrameSnapshot, type FrameEntry, type FrameSnapshot } from '../../src/frames/protocol';

interface Sender { id?: string; frameId?: number; tab?: { id: number }; documentId?: string }
type MessageListener = (message: unknown, sender: Sender) => unknown;
const mocks = vi.hoisted(() => ({
  runtimeSend: vi.fn<(message: unknown) => Promise<unknown>>(),
  message: vi.fn<(listener: MessageListener) => void>(),
  send: vi.fn<(tabId: number, message: unknown, target: { frameId: number }) => Promise<unknown>>(),
  inject: vi.fn<(options: unknown) => Promise<Array<{ result: boolean | string | null }>>>(),
  getFrame: vi.fn<() => Promise<{ documentId: string; url: string } | null>>(),
  getAllFrames: vi.fn<() => Promise<Array<{ frameId: number; parentFrameId: number; url?: string }>>>(),
  committed: vi.fn<(listener: (details: { tabId: number; frameId: number }) => void) => void>(),
  completed: vi.fn<(listener: (details: { tabId: number; frameId: number }) => void) => void>(),
}));

vi.mock('wxt/browser', () => ({ browser: {
  runtime: { id: 'extension', sendMessage: mocks.runtimeSend, onMessage: { addListener: mocks.message } },
  tabs: { sendMessage: mocks.send, onRemoved: { addListener: vi.fn() } },
  scripting: { executeScript: mocks.inject },
  webNavigation: { getFrame: mocks.getFrame, getAllFrames: mocks.getAllFrames,
    onCommitted: { addListener: mocks.committed }, onCompleted: { addListener: mocks.completed } },
} }));

function snapshot(id: number): FrameSnapshot {
  return { epoch: '', revision: 0, documentToken: `document-${id}`, label: `Cadre ${id}`, status: 'live', error: null, children: [],
    coverage: { partial: false, limitations: [], usedLanguageFallback: false },
    results: [{ id: 'shared-id', sessionId: 1, version: 1, checkId: 'IMG_ALT_ABSENT', message: 'Attribut alt absent',
      language: null, excerpt: 'Image', order: 0, valid: true }] };
}

const top: Sender = { id: 'extension', tab: { id: 7 }, frameId: 0, documentId: 'main-current' };
const message = (value: unknown, sender: Sender = top) => mocks.message.mock.lastCall![0](value, sender);

beforeEach(() => {
  vi.clearAllMocks();
  mocks.send.mockReset().mockResolvedValue(true);
  mocks.inject.mockReset().mockResolvedValue([{ result: true }]);
  mocks.getFrame.mockReset().mockResolvedValue({ documentId: 'main-current', url: 'https://example.org/' });
  mocks.getAllFrames.mockReset().mockResolvedValue([{ frameId: 0, parentFrameId: -1 }, { frameId: 1, parentFrameId: 0, url: 'https://other.example/' }]);
  mocks.runtimeSend.mockReset();
});

describe('relais des commandes entre cadres', () => {
  beforeEach(() => installFrameBroker());

  it('exclut seulement les domaines demandés et tous leurs descendants sur option', async () => {
    mocks.getAllFrames.mockResolvedValue([
      { frameId: 0, parentFrameId: -1, url: 'https://media.centrefran.co/' },
      { frameId: 1, parentFrameId: 0, url: 'https://lecentrefranco1.h5p.com/content/123' },
      { frameId: 2, parentFrameId: 0, url: 'https://media.centrefran.co/video' },
      { frameId: 3, parentFrameId: 1, url: 'https://other.example/' },
      { frameId: 4, parentFrameId: 3, url: 'about:srcdoc' },
      { frameId: 5, parentFrameId: 2, url: 'about:blank' },
      { frameId: 6, parentFrameId: 0, url: 'https://media.centrefran.co.example.org/' },
      { frameId: 7, parentFrameId: 0, url: 'https://example.org/?url=https://media.centrefran.co/' },
      { frameId: 8, parentFrameId: 7, url: 'https://media.centrefran.co/embed' },
    ]);
    expect(await message({ type: 'audit-frame-list' })).toHaveLength(8);
    expect(await message({ type: 'audit-frame-list', excludeMediaFrames: true })).toEqual([
      { frameId: 6, parentFrameId: 0 }, { frameId: 7, parentFrameId: 0 },
    ]);
    expect(mocks.inject).toHaveBeenCalledTimes(2);
    expect(mocks.inject.mock.calls.every(args => !('files' in (args[0] as object)))).toBe(true);
  });

  it('exclut un src H5P dans editorFrame même si son document et ses descendants sont about:blank', async () => {
    mocks.getAllFrames.mockResolvedValue([
      { frameId: 0, parentFrameId: -1, url: 'https://private.example/' },
      { frameId: 1, parentFrameId: 0, url: 'https://editor.example/' },
      { frameId: 2, parentFrameId: 1, url: 'about:blank' },
      { frameId: 3, parentFrameId: 2, url: 'about:srcdoc' },
    ]);
    mocks.send.mockResolvedValue({ documentToken: 'parent' });
    mocks.inject.mockResolvedValueOnce([{ result: 'https://editor.example/' }])
      .mockResolvedValueOnce([{ result: 'https://lecentrefranco1.h5p.com/content/1292967715484710508/embed' }])
      .mockResolvedValueOnce([{ result: '' }]);
    expect(await message({ type: 'audit-frame-list', excludeMediaFrames: true })).toEqual([{ frameId: 1, parentFrameId: 0 }]);
    expect(mocks.send.mock.calls.every(([, value]) => (value as { type: string }).type === 'audit-frame-probe')).toBe(true);
  });

  it('refuse une commande tardive qui analyserait un document H5P exclu', async () => {
    mocks.getFrame.mockResolvedValueOnce({ documentId: 'main-current', url: 'https://private.example/' })
      .mockResolvedValueOnce({ documentId: 'h5p-current', url: 'https://lecentrefranco1.h5p.com/content/1292967715484710508/embed' });
    expect(await message({ type: 'audit-frame-call', frameId: 1, command: { type: 'audit-frame-control', control: {
      epoch: 'page', revision: 1, active: true, autoScan: true, filters: { typography: true, images: true }, scan: true, excludeMediaFrames: true,
    } } })).toBeNull();
    expect(mocks.inject).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('combine l’exclusion des domaines et le périmètre editorFrame de CourseBuilder', async () => {
    mocks.getFrame.mockResolvedValue({ documentId: 'main-current', url: 'https://coursebuilder.centrefran.co/' });
    mocks.getAllFrames.mockResolvedValue([{ frameId: 1, parentFrameId: 0, url: 'https://media.centrefran.co/embed' }]);
    expect(await message({ type: 'audit-frame-list', excludeMediaFrames: true })).toEqual([]);
    expect(mocks.inject).not.toHaveBeenCalled();
  });

  it('limite CourseBuilder au cadre editorFrame, même parmi des cadres de même URL', async () => {
    mocks.getFrame.mockResolvedValue({ documentId: 'main-current', url: 'https://coursebuilder.centrefran.co/course/1' });
    mocks.getAllFrames.mockResolvedValue([
      { frameId: 0, parentFrameId: -1 },
      { frameId: 1, parentFrameId: 0, url: 'https://example.org/shared' },
      { frameId: 2, parentFrameId: 0, url: 'https://example.org/shared' },
      { frameId: 3, parentFrameId: 2 },
      { frameId: 4, parentFrameId: 0 },
    ]);
    mocks.inject.mockResolvedValueOnce([{ result: false }]).mockResolvedValueOnce([{ result: true }])
      .mockRejectedValueOnce(new Error('Cadre inaccessible'));
    expect(await message({ type: 'audit-frame-list' })).toEqual([{ frameId: 2, parentFrameId: 0 }]);
    expect(mocks.inject).toHaveBeenCalledTimes(3);
    expect(mocks.inject).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 7, frameIds: [2] }, args: ['extension'] }));
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('ne revient pas au scan global si editorFrame est absent', async () => {
    mocks.getFrame.mockResolvedValue({ documentId: 'main-current', url: 'https://coursebuilder.centrefran.co/' });
    mocks.inject.mockResolvedValue([{ result: false }]);
    expect(await message({ type: 'audit-frame-list' })).toEqual([]);
  });

  it('réserve les commandes au document principal courant et ne renvoie pas les URL', async () => {
    expect(message({ type: 'audit-frame-list' }, { ...top, frameId: 2 })).toBeUndefined();
    expect(message({ type: 'audit-frame-list' }, { ...top, id: 'other' })).toBeUndefined();
    expect(await message({ type: 'audit-frame-list' }, { ...top, documentId: 'old-document' })).toBeNull();
    expect(mocks.getAllFrames).not.toHaveBeenCalled();
    expect(await message({ type: 'audit-frame-list' })).toEqual([{ frameId: 1, parentFrameId: 0 }]);
  });

  it('injecte une seule fois un cadre malgré deux commandes rapprochées', async () => {
    let finish!: (value: Array<{ result: boolean }>) => void;
    let installed = false;
    mocks.send.mockImplementation(async (_tab, message) => {
      if ((message as { type: string }).type === 'audit-frame-probe') {
        if (!installed) throw new Error('Pas de script');
        return { documentToken: 'document-1' };
      }
      return snapshot(1);
    });
    mocks.inject.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const call = { type: 'audit-frame-call', frameId: 1, command: { type: 'audit-frame-control', control: {
      epoch: 'page', revision: 1, active: true, autoScan: true, filters: { typography: true, images: true }, scan: true,
    } } };
    const first = message(call);
    const second = message(call);
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(1));
    expect(mocks.inject).toHaveBeenCalledWith({ target: { tabId: 7, frameIds: [1] }, files: ['/content-scripts/audit.js'] });
    installed = true;
    finish([{ result: true }]);
    await Promise.all([first, second]);
    expect(mocks.inject).toHaveBeenCalledTimes(1);
  });

  it('utilise l’identité réelle du cadre pour ses notifications', async () => {
    message({ type: 'audit-frame-changed', frameId: 99 }, { ...top, frameId: 2 });
    expect(mocks.send).toHaveBeenCalledWith(7, { type: 'audit-frame-changed', frameId: 2 }, { frameId: 0 });
    mocks.committed.mock.lastCall![0]({ tabId: 7, frameId: 2 });
    expect(mocks.send).toHaveBeenCalledWith(7, { type: 'audit-frame-navigation', frameId: 2 }, { frameId: 0 });
    mocks.completed.mock.lastCall![0]({ tabId: 7, frameId: 2 });
    expect(mocks.send).toHaveBeenCalledWith(7, { type: 'audit-frames-changed' }, { frameId: 0 });
    expect(message({ type: 'audit-frame-call', frameId: 0, command: { type: 'audit-frame-control' } })).toBeUndefined();
  });

  it('annule une commande d’analyse si l’arrêt arrive pendant l’injection du cadre', async () => {
    let finish!: (value: Array<{ result: boolean }>) => void;
    let installed = false;
    mocks.send.mockImplementation(async (_tab, value) => {
      const item = value as { type: string };
      if (item.type === 'audit-frame-probe') {
        if (!installed) throw new Error('Pas encore injecté');
        return { documentToken: 'document-1' };
      }
      return true;
    });
    mocks.inject.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const running = message({ type: 'audit-frame-call', frameId: 1, command: { type: 'audit-frame-control', control: {
      epoch: 'page', revision: 1, active: true, autoScan: true, filters: { typography: true, images: true }, scan: true,
    } } });
    await vi.waitFor(() => expect(mocks.inject).toHaveBeenCalledTimes(1));
    const stopping = message({ type: 'audit-frame-call', frameId: 1, command: { type: 'audit-frame-stop', epoch: 'page', revision: 2 } });
    await vi.waitFor(() => expect(mocks.getFrame.mock.calls.length).toBeGreaterThanOrEqual(3));
    installed = true;
    finish([{ result: true }]);
    await Promise.all([running, stopping]);
    expect(mocks.send.mock.calls.some(([, value]) => (value as { type: string }).type === 'audit-frame-control')).toBe(false);
  });

  it('n’injecte pas un nouveau script pour arrêter un cadre ou si le document principal a changé', async () => {
    await message({ type: 'audit-frame-call', frameId: 1, command: { type: 'audit-frame-stop' } });
    expect(mocks.inject).not.toHaveBeenCalled();
    mocks.getFrame.mockResolvedValueOnce({ documentId: 'new-document', url: 'https://example.org/' });
    expect(await message({ type: 'audit-frame-call', frameId: 1, command: { type: 'audit-frame-control' } })).toBeNull();
    expect(mocks.inject).not.toHaveBeenCalled();
  });
});

describe('agrégation et cycle de vie des cadres', () => {
  let data: Map<number, FrameSnapshot>;
  let list: Array<{ frameId: number; parentFrameId: number }>;
  let coordinator: FrameCoordinator;
  let update: ReturnType<typeof vi.fn<(entries: FrameEntry[], limitations: string[], pending: boolean) => void>>;

  beforeEach(() => {
    data = new Map([[1, snapshot(1)], [2, snapshot(2)]]);
    list = [{ frameId: 1, parentFrameId: 0 }, { frameId: 2, parentFrameId: 1 }];
    update = vi.fn();
    coordinator = new FrameCoordinator(update);
    mocks.runtimeSend.mockImplementation(async value => {
      const message = value as { type: string; frameId: number; command: { type: string; control: { epoch: string; revision: number } } };
      if (message.type === 'audit-frame-list') return list;
      const item = data.get(message.frameId);
      if (!item) return null;
      if (message.command.type === 'audit-frame-control') Object.assign(item, { epoch: message.command.control.epoch, revision: message.command.control.revision });
      return structuredClone(item);
    });
  });

  const entries = () => update.mock.lastCall?.[0] ?? [];
  const settled = () => vi.waitFor(() => { expect(update.mock.lastCall?.[2]).toBe(false); expect(entries()).toHaveLength(2); });

  it('propage l’outil alt sans démarrer les scans et l’arrête dans tous les cadres', async () => {
    coordinator.configure({ typography: false, images: false }, false, true);
    await settled();
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ frameId: 1,
      command: expect.objectContaining({ control: expect.objectContaining({ showImageAlts: true, active: false, scan: false }) }) }));
    data.set(3, snapshot(3)); list.push({ frameId: 3, parentFrameId: 0 });
    await coordinator.refresh();
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ frameId: 3,
      command: expect.objectContaining({ control: expect.objectContaining({ showImageAlts: true, active: false, scan: false }) }) }));
    coordinator.configure({ typography: false, images: false }, false, false);
    expect(entries()).toHaveLength(0);
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ frameId: 3,
      command: expect.objectContaining({ type: 'audit-frame-stop' }) }));
  });

  it('agrège les cadres et transmet les filtres et le mode de rescan', async () => {
    coordinator.analyze();
    await settled();
    expect(entries().map(item => item.frameId)).toEqual([1, 2]);
    coordinator.configure({ typography: false, images: true }, false);
    await settled();
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ type: 'audit-frame-call', frameId: 1,
      command: expect.objectContaining({ type: 'audit-frame-control', control: expect.objectContaining({ autoScan: false, filters: { typography: false, images: true }, scan: false }) }) }));
  });

  it('force un passage manuel mais ne démarre pas automatiquement un nouveau cadre en mode manuel', async () => {
    coordinator.configure({ typography: true, images: true }, false);
    coordinator.analyze();
    await settled();
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ frameId: 1,
      command: expect.objectContaining({ control: expect.objectContaining({ scan: true, autoScan: false }) }) }));
    data.set(3, snapshot(3)); list.push({ frameId: 3, parentFrameId: 0 });
    await coordinator.refresh();
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ frameId: 3,
      command: expect.objectContaining({ control: expect.objectContaining({ scan: false, autoScan: false }) }) }));
  });

  it('transmet une modification de règle seule sans demander une nouvelle analyse', async () => {
    coordinator.analyze();
    await settled();
    mocks.runtimeSend.mockClear();
    const filters = { typography: true, images: true, rules: { FR_NBSP_PERCENT: false } };
    coordinator.configure(filters, true);
    await settled();
    expect(mocks.runtimeSend).toHaveBeenCalledWith(expect.objectContaining({ frameId: 1,
      command: expect.objectContaining({ control: expect.objectContaining({ filters, scan: false }) }) }));
  });

  it('retire les descendants d’un cadre masqué et les réaffiche quand il redevient visible', async () => {
    data.get(1)!.children = [{ documentToken: 'document-2', visible: true }];
    coordinator.analyze();
    await settled();
    coordinator.setVisibility([{ documentToken: 'document-1', visible: false }]);
    expect(entries()).toHaveLength(0);
    coordinator.setVisibility([{ documentToken: 'document-1', visible: true }]);
    expect(entries()).toHaveLength(2);
    data.get(1)!.children[0]!.visible = false;
    coordinator.changed(1);
    await vi.waitFor(() => expect(entries().map(item => item.frameId)).toEqual([1]));
  });

  it('ignore une réponse tardive après navigation ou arrêt', async () => {
    coordinator.analyze();
    await settled();
    let finish!: (value: unknown) => void;
    mocks.runtimeSend.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    coordinator.changed(1);
    coordinator.navigated(1);
    expect(entries()).toHaveLength(0);
    finish(structuredClone(data.get(1)));
    await Promise.resolve(); await Promise.resolve();
    expect(entries()).toHaveLength(0);
    coordinator.stop();
    expect(update.mock.lastCall?.[2]).toBe(false);
    expect(entries()).toHaveLength(0);
  });

  it('annonce les cadres non accessibles tout en conservant les autres résultats', async () => {
    data.delete(2);
    coordinator.analyze();
    await vi.waitFor(() => { expect(update.mock.lastCall?.[2]).toBe(false); expect(entries()).toHaveLength(1); });
    expect(update.mock.lastCall?.[1][0]).toContain('1 iframe inaccessible');
    list = [{ frameId: 1, parentFrameId: 0 }];
    await coordinator.refresh();
    expect(update.mock.lastCall?.[1]).toEqual([]);
  });

  it('arrête un cadre sorti du périmètre et permet son retour', async () => {
    coordinator.analyze();
    await settled();
    list = [{ frameId: 1, parentFrameId: 0 }];
    await coordinator.refresh();
    const stop = mocks.runtimeSend.mock.calls.map(([value]) => value as { frameId?: number; command?: { type: string; revision: number } })
      .find(value => value.frameId === 2 && value.command?.type === 'audit-frame-stop');
    expect(stop).toBeDefined();
    list.push({ frameId: 2, parentFrameId: 0 });
    await coordinator.refresh();
    expect(entries()).toHaveLength(2);
    expect(data.get(2)!.revision).toBeGreaterThan(stop!.command!.revision);
  });
});

describe('données échangées entre cadres', () => {
  it('ne sérialise aucune cible DOM et rejette une structure invalide', () => {
    const image = document.createElement('img');
    document.body.append(image);
    const serialized = frameSnapshot({ status: 'live', autoScan: true, filters: { typography: true, images: true },
      coverage: { partial: false, limitations: [], usedLanguageFallback: false }, error: null,
      results: [{ ...snapshot(1).results[0]!, target: { kind: 'element', element: image, expectedAlt: null } }] },
    { epoch: 'page', revision: 1, active: true, autoScan: true, filters: { typography: true, images: true }, scan: true }, 'doc', document, []);
    expect(isFrameSnapshot(JSON.parse(JSON.stringify(serialized)))).toBe(true);
    expect(serialized.results[0]).not.toHaveProperty('target');
    expect(isFrameSnapshot({ ...serialized, results: [{ checkId: 'unknown' }] })).toBe(false);
    image.remove();
  });
});
