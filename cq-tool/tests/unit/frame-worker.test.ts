import { beforeEach, describe, expect, it, vi } from 'vitest';
import { startFrameWorker } from '../../src/frames/worker';
import type { FrameControl } from '../../src/frames/protocol';

type Listener = (message: unknown, sender: { id?: string }) => unknown;
const mocks = vi.hoisted(() => ({
  add: vi.fn<(listener: Listener) => void>(), remove: vi.fn(), send: vi.fn(async () => undefined),
  analyze: vi.fn(), stop: vi.fn(), setFilters: vi.fn(), setAutoScan: vi.fn(), setImageAlts: vi.fn(), setHeadingLevels: vi.fn(), setTabOrder: vi.fn(), destroy: vi.fn(), clearSelection: vi.fn(), select: vi.fn(async () => true),
  correct: vi.fn(async () => ({ ok: true, undoId: 'fix-1', message: 'Corrigé.' })), undo: vi.fn(async () => ({ ok: true, message: 'Annulé.' })),
}));
vi.mock('wxt/browser', () => ({ browser: { runtime: { id: 'extension', sendMessage: mocks.send,
  onMessage: { addListener: mocks.add, removeListener: mocks.remove } } } }));
vi.mock('../../src/app/session', () => ({ AuditSession: class {
  analyze = mocks.analyze; stop = mocks.stop; setFilters = mocks.setFilters; setAutoScan = mocks.setAutoScan; destroy = mocks.destroy;
  clearSelection = mocks.clearSelection; selectResult = mocks.select; resume = vi.fn();
  setImageAlts = mocks.setImageAlts; setHeadingLevels = mocks.setHeadingLevels; setTabOrder = mocks.setTabOrder;
  correctResult = mocks.correct; undoCorrection = mocks.undo;
  getSnapshot = () => ({ status: 'live', results: [], error: null, filters: { typography: true, images: true }, autoScan: true,
    coverage: { partial: false, limitations: [], usedLanguageFallback: false } });
} }));

let cleanup: () => void;
let documentToken: string;
const control: FrameControl = { epoch: 'page', revision: 1, active: true, autoScan: true, filters: { typography: true, images: true }, scan: true };
const message = (value: unknown) => mocks.add.mock.lastCall![0](value, { id: 'extension' });

beforeEach(async () => {
  vi.clearAllMocks();
  startFrameWorker(callback => { cleanup = callback; }, { reveal: vi.fn(), register: vi.fn(), visibility: () => [], onChanged: vi.fn(), destroy: vi.fn() });
  documentToken = (await message({ type: 'audit-frame-probe' }) as { documentToken: string }).documentToken;
});

describe('session isolée d’une iframe', () => {
  it('réserve les corrections et annulations au document, à la révision et au suivi actifs', async () => {
    await message({ type: 'audit-frame-control', documentToken, control });
    const command = { type: 'audit-frame-fix', epoch: 'page', revision: 1, documentToken, resultId: 'text' };
    await message({ ...command, documentToken: 'ancien' });
    await message({ ...command, revision: 0 });
    expect(mocks.correct).not.toHaveBeenCalled();
    expect(await message(command)).toEqual({ ok: true, undoId: 'fix-1', message: 'Corrigé.' });
    await message({ ...command, type: 'audit-frame-undo', undoId: 'fix-1' });
    expect(mocks.undo).toHaveBeenCalledWith('fix-1');
    await message({ type: 'audit-frame-stop', epoch: 'page', revision: 2 });
    await message({ ...command, revision: 2 });
    expect(mocks.correct).toHaveBeenCalledTimes(1);
  });
  it('active seulement les étiquettes sur demande sans lancer les contrôles', async () => {
    await message({ type: 'audit-frame-control', documentToken, control: { ...control, active: false, scan: false, showImageAlts: true, showHeadingLevels: true, showTabOrder: true } });
    expect(mocks.analyze).not.toHaveBeenCalled();
    expect(mocks.setImageAlts).toHaveBeenLastCalledWith(true, false);
    expect(mocks.setHeadingLevels).toHaveBeenLastCalledWith(true, false);
    expect(mocks.setTabOrder).toHaveBeenLastCalledWith(true, false);
    await message({ type: 'audit-frame-stop', epoch: 'page', revision: 2 });
    expect(mocks.stop).toHaveBeenLastCalledWith(false);
  });
  it('n’analyse que le document et la génération visés', async () => {
    await message({ type: 'audit-frame-control', documentToken: 'ancien-document', control });
    expect(mocks.analyze).not.toHaveBeenCalled();
    await message({ type: 'audit-frame-control', documentToken, control: { ...control, revision: 2 } });
    expect(mocks.analyze).toHaveBeenCalledTimes(1);
    await message({ type: 'audit-frame-control', documentToken, control });
    expect(mocks.analyze).toHaveBeenCalledTimes(1);
  });

  it('retient un arrêt reçu avant la première commande et autorise une relance plus récente', async () => {
    await message({ type: 'audit-frame-stop', epoch: 'page', revision: 2 });
    await message({ type: 'audit-frame-control', documentToken, control });
    expect(mocks.analyze).not.toHaveBeenCalled();
    await message({ type: 'audit-frame-control', documentToken, control: { ...control, revision: 3 } });
    expect(mocks.analyze).toHaveBeenCalledTimes(1);
    await message({ type: 'audit-frame-stop', epoch: 'page', revision: 4 });
    expect(mocks.stop).toHaveBeenCalledWith(false);
  });

  it('rejette une sélection périmée et libère son écouteur à l’invalidation', async () => {
    await message({ type: 'audit-frame-control', documentToken, control });
    expect(message({ type: 'audit-frame-select', epoch: 'page', documentToken: 'ancien', resultId: 'image' })).toBeUndefined();
    expect(mocks.select).not.toHaveBeenCalled();
    expect(await message({ type: 'audit-frame-select', epoch: 'page', documentToken, resultId: 'image' })).toBe(true);
    cleanup();
    expect(mocks.remove).toHaveBeenCalledWith(mocks.add.mock.lastCall![0]);
    expect(mocks.destroy).toHaveBeenCalledTimes(1);
  });
});
