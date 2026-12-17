import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditSession } from '../../src/app/session';
import type { FixReply } from '../../src/core/types';
import { REFERENCE_CHECK_IDS } from '../helpers/checks';

vi.mock('../../src/rendering/overlays', () => ({ Marks: class { update() {} clear() {} destroy() {} } }));
vi.mock('../../src/core/run-checks', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/core/run-checks')>();
  return { ...actual, runChecks: (document: Document, options: import('../../src/core/run-checks').RunOptions) =>
    actual.runChecks(document, { ...options, checkIds: REFERENCE_CHECK_IDS }) };
});
let session: AuditSession;
const settled = () => vi.waitFor(() => expect(['live', 'outdated']).toContain(session.getSnapshot().status));
beforeEach(() => { document.documentElement.lang = 'fr'; document.body.innerHTML = '<p>25%</p>'; });
afterEach(() => { session?.destroy(); document.body.replaceChildren(); });
async function start(autoScan = true) {
  session = new AuditSession(document, undefined, { headless: true, autoScan });
  session.analyze();
  await settled();
}

describe('corrections coordonnées par la session', () => {
  it('efface l’historique à l’arrêt sans annuler les modifications déjà appliquées', async () => {
    await start();
    await session.correctResult(session.getSnapshot().results[0]!.id);
    await settled();
    expect(session.getSnapshot().canUndo).toBe(true);
    session.stop();
    expect(session.getSnapshot().canUndo).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('25\u00a0%');
    session.analyze(); await settled();
    expect((await session.undoCorrection()).ok).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('25\u00a0%');
  });
  it('corrige et annule avec réanalyse même lorsque le rescan automatique est désactivé', async () => {
    await start(false);
    const original = session.getSnapshot().results[0]!;
    expect((await session.correctResult(original.id)).ok).toBe(true);
    await vi.waitFor(() => expect(session.getSnapshot().results).toHaveLength(0));
    await settled();
    expect(session.getSnapshot().autoScan).toBe(false);
    expect(session.getSnapshot().canUndo).toBe(true);
    expect((await session.undoCorrection()).ok).toBe(true);
    await vi.waitFor(() => expect(session.getSnapshot().results).toHaveLength(1));
    expect(document.querySelector('p')!.textContent).toBe('25%');
    expect(session.getSnapshot().canUndo).toBe(false);
  });

  it('refuse un ancien résultat modifié en mode manuel sans réécrire le contenu', async () => {
    await start(false);
    const id = session.getSnapshot().results[0]!.id;
    document.querySelector('p')!.textContent = '35%';
    await vi.waitFor(() => expect(session.getSnapshot().status).toBe('outdated'));
    expect((await session.correctResult(id)).ok).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('35%');
    expect(session.getSnapshot().canUndo).toBe(false);
  });

  it('refuse d’annuler si le site a modifié le texte corrigé et vide l’historique à l’arrêt', async () => {
    await start(false);
    await session.correctResult(session.getSnapshot().results[0]!.id);
    await settled();
    document.querySelector('p')!.textContent = '45\u00a0%';
    await vi.waitFor(() => expect(session.getSnapshot().status).toBe('outdated'));
    expect((await session.undoCorrection()).ok).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('45\u00a0%');
    expect(session.getSnapshot().canUndo).toBe(false);
    session.stop();
    expect((await session.undoCorrection()).ok).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('45\u00a0%');
  });

  it('ignore une réponse de correction d’iframe reçue après l’arrêt', async () => {
    let complete!: (reply: FixReply) => void;
    const pending = new Promise<FixReply>(resolve => { complete = resolve; });
    session = new AuditSession(document, undefined, { headless: true, onFixFrame: () => pending });
    session.analyze(); await settled();
    session.setFrames([{ frameId: 1, parentFrameId: 0, snapshot: {
      epoch: 'page', revision: 1, documentToken: 'doc', label: 'Cadre', status: 'live', error: null, children: [],
      coverage: { partial: false, limitations: [], usedLanguageFallback: false }, results: [{
        id: 'remote', sessionId: 1, version: 1, checkId: 'FR_NBSP_PERCENT', message: 'Espace insécable avant %',
        language: null, excerpt: '25%', order: 0, valid: true, fixId: 'insert-nbsp',
      }],
    } }], [], false);
    const id = session.getSnapshot().results.find(result => result.target.kind === 'frame')!.id;
    const edit = session.correctResult(id);
    session.stop();
    complete({ ok: true, undoId: 'late', message: 'Correction appliquée.' });
    expect((await edit).ok).toBe(false);
    expect(session.getSnapshot().canUndo).toBe(false);
    expect(session.getSnapshot().status).toBe('stopped');
  });
});
