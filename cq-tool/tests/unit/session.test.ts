import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuditResult } from '../../src/core/types';
import type { RunOptions, Scan } from '../../src/core/run-checks';
import { AuditSession, startAudit } from '../../src/app/session';
import type { FrameEntry } from '../../src/frames/protocol';
import { NO_FILTERS, REFERENCE_CHECK_IDS } from '../helpers/checks';

const behavior = vi.hoisted(() => ({
  runChecks: vi.fn<(document: Document, options: RunOptions) => Promise<Scan>>(),
  updateMarks: vi.fn<(results: readonly AuditResult[], selected: string | null) => void>(),
  clearMarks: vi.fn<() => void>(),
  destroyMarks: vi.fn<() => void>(),
  navigateTo: vi.fn<() => Promise<boolean>>(),
}));

// Happy DOM ne calcule pas la géométrie. Le moteur, le panneau et l'observateur
// restent réels; le moteur n'est différé que dans les cas de concurrence.
vi.mock('../../src/rendering/overlays', () => ({
  Marks: class {
    update = behavior.updateMarks;
    clear = behavior.clearMarks;
    destroy = behavior.destroyMarks;
  },
}));
vi.mock('../../src/rendering/navigation', () => ({ navigateTo: behavior.navigateTo }));
vi.mock('../../src/core/run-checks', () => ({ runChecks: behavior.runChecks }));

let realRunChecks: (document: Document, options: RunOptions) => Promise<Scan>;
let session: AuditSession | null = null;

beforeAll(async () => {
  const actual = await vi.importActual<typeof import('../../src/core/run-checks')>('../../src/core/run-checks');
  realRunChecks = (document, options) => actual.runChecks(document, { ...options, checkIds: REFERENCE_CHECK_IDS });
});

beforeEach(() => {
  document.documentElement.lang = 'fr';
  document.body.replaceChildren();
  behavior.runChecks.mockReset();
  behavior.runChecks.mockImplementation((document, options) => realRunChecks(document, options));
  behavior.updateMarks.mockClear();
  behavior.clearMarks.mockClear();
  behavior.destroyMarks.mockClear();
  behavior.navigateTo.mockReset();
  behavior.navigateTo.mockResolvedValue(false);
  session = null;
});

afterEach(() => {
  session?.destroy();
  session = null;
  document.body.replaceChildren();
  document.documentElement.removeAttribute('lang');
  vi.useRealTimers();
});

function shadow(): ShadowRoot {
  const host = document.querySelector<HTMLElement>('[data-web-audit-root]');
  if (!host?.shadowRoot) throw new Error('Panneau absent');
  return host.shadowRoot;
}

function status(): string {
  return shadow().querySelector('[data-audit-status]')!.textContent ?? '';
}

function rows(): NodeListOf<HTMLButtonElement> {
  return shadow().querySelectorAll<HTMLButtonElement>('[data-audit-result]');
}

function analyzeButton(): HTMLButtonElement {
  return shadow().querySelector<HTMLButtonElement>('[data-audit-analyze]')!;
}

function begin(): AuditSession {
  session = startAudit();
  shadow().querySelector<HTMLButtonElement>('[data-audit-launcher]')!.click();
  analyzeButton().click();
  return session;
}

async function settled(): Promise<void> {
  await vi.waitFor(() => expect(analyzeButton().disabled).toBe(false), { interval: 5, timeout: 1500 });
}

it('conserve le panneau et les résultats des cadres sans analyser le document hors périmètre', async () => {
  document.body.innerHTML = '<h1>Interface</h1><p>25%</p><img src="interface.png">';
  const onFramesChanged = vi.fn();
  session = new AuditSession(document, undefined, { scanDocument: false, onFramesChanged });
  session.analyze();
  await settled();
  expect(behavior.runChecks).not.toHaveBeenCalled();
  expect(session.getSnapshot().results).toEqual([]);
  expect(document.querySelector('[data-web-audit-root]')).not.toBeNull();
  session.setImageAlts(true);
  session.setHeadingLevels(true);
  session.setTabOrder(true);
  expect(document.querySelector('[data-audit-alt-overlay], [data-audit-heading-overlay], [data-audit-tab-overlay]')).toBeNull();
  const frame = document.createElement('iframe');
  frame.srcdoc = '<html><body></body></html>';
  document.body.append(frame);
  await vi.waitFor(() => expect(onFramesChanged).toHaveBeenCalled());
  expect(behavior.runChecks).not.toHaveBeenCalled();
});

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}

function currentMarks(): readonly AuditResult[] {
  return behavior.updateMarks.mock.lastCall?.[0] ?? [];
}

describe('cycle de vie de la session avec panneau et MutationObserver réels', () => {
  it('conserve le bilan sur les deux passages du titre et traite les autres mutations du même lot', async () => {
    document.body.className = 'skin-vector';
    document.body.innerHTML = '<label id="vector-page-titlebar-toc-label" class="cdx-button--weight-quiet">Sommaire</label><p>25%</p>';
    try {
      begin();
      await settled();
      const label = document.querySelector('label')!;
      const panel = shadow().querySelector('input')!;
      for (const below of [true, false]) {
        document.body.classList.toggle('vector-below-page-title', below);
        label.classList.toggle('cdx-button--weight-quiet', !below);
        panel.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
        await new Promise(resolve => setTimeout(resolve, 140));
        expect(behavior.runChecks).toHaveBeenCalledTimes(1);
        expect(session!.getSnapshot().status).toBe('live');
      }
      document.body.classList.add('vector-below-page-title', 'new-layout');
      await vi.waitFor(() => expect(behavior.runChecks).toHaveBeenCalledTimes(2));
      document.body.classList.remove('vector-below-page-title');
      document.querySelector('p')!.textContent = '50%';
      await vi.waitFor(() => expect(rows()[0]?.textContent).toContain('50%'));
    } finally {
      document.body.removeAttribute('class');
    }
  });

  it('agrège les cadres avec des identifiants distincts, les filtres et les états d’analyse', async () => {
    const selectFrame = vi.fn(async () => true);
    session = startAudit(undefined, { onSelectFrame: selectFrame });
    session.analyze();
    await settled();
    const frame = (id: number): FrameEntry => ({ frameId: id, parentFrameId: 0, snapshot: {
      epoch: 'page', revision: 1, documentToken: `doc-${id}`, label: `Cadre ${id}`, status: 'live', error: null, children: [],
      coverage: { partial: false, limitations: [], usedLanguageFallback: false },
      results: [{ id: 'identique', sessionId: 1, version: 1, checkId: 'IMG_ALT_ABSENT', message: 'Attribut alt absent',
        language: null, excerpt: 'Image', order: 0, valid: true }],
    } });
    session.setFrames([frame(1), frame(2)], [], false);
    expect(rows()).toHaveLength(2);
    expect(new Set(session.getSnapshot().results.map(result => result.id)).size).toBe(2);
    expect(rows()[0]!.textContent).toContain('Iframe · Cadre 1');
    rows()[0]!.click();
    await vi.waitFor(() => expect(selectFrame).toHaveBeenCalledWith({ kind: 'frame', frameId: 1, documentToken: 'doc-1', resultId: 'identique' }, 0));
    session.setFilters({ typography: true, images: false });
    expect(rows()).toHaveLength(0);
    session.setFilters({ typography: true, images: true });
    session.setFrames([frame(1)], [], true);
    expect(analyzeButton().disabled).toBe(true);
    session.setFrames([frame(1)], ['Un cadre est inaccessible.'], false);
    expect(status()).toContain('Analyse partielle');
    expect(analyzeButton().disabled).toBe(false);
    session.stop();
    session.setFrames([], [], false);
    expect(rows()).toHaveLength(0);
  });

  it('analyse un cadre sans installer de panneau et signale ses nouveaux résultats', async () => {
    const update = vi.fn();
    document.body.innerHTML = '<img>';
    session = new AuditSession(document, undefined, { headless: true, onSnapshot: update });
    session.analyze();
    await vi.waitFor(() => expect(session!.getSnapshot().status).toBe('live'));
    expect(session.getSnapshot().results).toHaveLength(1);
    expect(document.querySelector('[data-audit-launcher]')).toBeNull();
    expect(update).toHaveBeenCalled();
  });

  it('permet l’analyse manuelle sans rescan après les modifications, puis réactive le suivi', async () => {
    document.body.innerHTML = '<p>25%</p>';
    session = startAudit(undefined, { autoScan: false });
    session.analyze();
    await settled();
    expect(rows()).toHaveLength(1);
    expect(status()).toContain('Suivi manuel');
    expect(status()).not.toContain('Suivi en direct');
    const scans = behavior.runChecks.mock.calls.length;
    document.querySelector('p')!.textContent = '50%';
    await vi.waitFor(() => expect(status()).toContain('La page a changé'), { interval: 5 });
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.textContent).toContain('25%');
    rows()[0]!.click();
    await vi.waitFor(() => expect(status()).toContain('Cette cible a changé'));
    expect(rows()).toHaveLength(1);
    await new Promise(resolve => setTimeout(resolve, 120));
    expect(behavior.runChecks).toHaveBeenCalledTimes(scans);
    expect(analyzeButton().disabled).toBe(false);
    analyzeButton().click();
    await settled();
    expect(rows()[0]!.textContent).toContain('50%');
    session.setAutoScan(true);
    document.querySelector('p')!.textContent = '75%';
    await vi.waitFor(() => expect(rows()[0]?.textContent).toContain('75%'), { interval: 5 });
    expect(status()).toContain('Suivi en direct');
  });

  it('annule un rescan déjà programmé quand l’option est décochée', async () => {
    document.body.innerHTML = '<p>25%</p>';
    begin();
    await settled();
    const scans = behavior.runChecks.mock.calls.length;
    document.querySelector('p')!.textContent = '50%';
    await vi.waitFor(() => expect(status()).toContain('Actualisation en cours'), { interval: 1 });
    // Le changement passe par la même case que celle utilisée dans le navigateur.
    shadow().querySelector<HTMLInputElement>('[data-audit-auto-scan]')!.click();
    await new Promise(resolve => setTimeout(resolve, 120));
    expect(behavior.runChecks).toHaveBeenCalledTimes(scans);
    expect(status()).toContain('La page a changé');
    analyzeButton().click();
    await settled();
    expect(rows()[0]!.textContent).toContain('50%');
  });

  it('conserve le mode manuel après arrêt et restauration de page sans relancer l’analyse', async () => {
    const save = vi.fn();
    session = startAudit(undefined, { onAutoScanChanged: save });
    session.setAutoScan(false);
    expect(save).toHaveBeenCalledWith(false);
    session.resume(true);
    expect(behavior.runChecks).not.toHaveBeenCalled();
    expect(status()).toBe('Prêt à analyser cette page.');
    session.analyze();
    await settled();
    window.dispatchEvent(new Event('pagehide'));
    session.resume(true);
    expect(behavior.runChecks).toHaveBeenCalledTimes(1);
    expect(status()).toBe('Prêt à analyser cette page.');
    expect(shadow().querySelector<HTMLInputElement>('[data-audit-auto-scan]')!.checked).toBe(false);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('filtre immédiatement la liste et les marques pour les quatre combinaisons', async () => {
    document.body.innerHTML = '<p>25%</p><img>';
    begin();
    await settled();
    expect(rows()).toHaveLength(2);
    const scans = behavior.runChecks.mock.calls.length;
    const typography = shadow().querySelector<HTMLInputElement>('[data-audit-filter="typography"]')!;
    const images = shadow().querySelector<HTMLInputElement>('[data-audit-filter="images"]')!;
    typography.click();
    expect(rows()).toHaveLength(1);
    expect(currentMarks().map(result => result.checkId)).toEqual(['IMG_ALT_ABSENT']);
    images.click();
    shadow().querySelector<HTMLInputElement>('[data-audit-filter="structure"]')!.click();
    for (const family of ['links', 'references', 'headings', 'forms', 'responsive', 'content', 'publication', 'accessibility']) {
      shadow().querySelector<HTMLInputElement>(`[data-audit-filter="${family}"]`)!.click();
    }
    expect(rows()).toHaveLength(0);
    expect(currentMarks()).toHaveLength(0);
    expect(status()).toBe('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
    typography.click();
    expect(rows()).toHaveLength(1);
    expect(currentMarks().map(result => result.checkId)).toEqual(['FR_NBSP_PERCENT']);
    images.click();
    expect(rows()).toHaveLength(2);
    expect(currentMarks()).toHaveLength(2);
    expect(behavior.runChecks).toHaveBeenCalledTimes(scans);
  });

  it('filtre une règle sans nouveau scan et garde ses compteurs à jour pendant les mutations', async () => {
    document.body.innerHTML = '<p>Attention:</p><p>25%</p><p>Il y retourne</p>';
    begin();
    await settled();
    expect(rows()).toHaveLength(3);
    const scans = behavior.runChecks.mock.calls.length;
    session!.setFilters({ typography: true, images: true, rules: { FR_NBSP_COLON: false } });
    expect(rows()).toHaveLength(2);
    expect(currentMarks().map(result => result.checkId)).toEqual(['FR_NBSP_PERCENT', 'FR_NBSP_Y']);
    expect(behavior.runChecks).toHaveBeenCalledTimes(scans);
    document.body.querySelector('p')!.textContent = 'Attention: suite:';
    await vi.waitFor(() => expect(shadow().querySelector('[data-audit-count="FR_NBSP_COLON"]')!.textContent).toBe('2'));
    expect(rows()).toHaveLength(2);
    session!.setFilters({ typography: true, images: true });
    expect(rows()).toHaveLength(4);
    expect(currentMarks()).toHaveLength(4);
  });

  it('garde les filtres pendant les mutations, l’arrêt et la reprise', async () => {
    const save = vi.fn();
    document.body.innerHTML = '<p>25%</p>';
    session = startAudit(undefined, { filters: { typography: false, images: true }, onFiltersChanged: save });
    session.analyze();
    await settled();
    expect(rows()).toHaveLength(0);
    expect(status()).toContain('masqué par les filtres');
    document.body.append(document.createElement('img'));
    await vi.waitFor(() => expect(rows()).toHaveLength(1), { interval: 5, timeout: 1500 });
    expect(currentMarks().map(result => result.checkId)).toEqual(['IMG_ALT_ABSENT']);
    session.stop();
    session.analyze();
    await settled();
    expect(rows()).toHaveLength(1);
    expect(shadow().querySelector<HTMLInputElement>('[data-audit-filter="typography"]')!.checked).toBe(false);
    expect(save).not.toHaveBeenCalled();
    session.setFilters({ typography: true, images: true });
    expect(save).toHaveBeenCalledWith({ typography: true, images: true });
    expect(rows()).toHaveLength(2);
  });

  it('distingue l’arrêt volontaire de la suspension pendant une navigation', async () => {
    const changed = vi.fn();
    document.body.innerHTML = '<p>25%</p>';
    session = startAudit(changed);
    session.analyze();
    await settled();
    expect(changed.mock.calls).toEqual([[true]]);
    window.dispatchEvent(new Event('pagehide'));
    expect(rows()).toHaveLength(0);
    expect(changed.mock.calls).toEqual([[true]]);
    session.resume(true);
    await settled();
    expect(rows()).toHaveLength(1);
    expect(changed.mock.calls).toEqual([[true]]);
    session.stop();
    expect(changed.mock.calls).toEqual([[true], [false]]);
    session.destroy();
    expect(changed.mock.calls).toEqual([[true], [false]]);
  });

  it('ne relance pas une session déjà active lors d’une reprise répétée', async () => {
    const changed = vi.fn();
    session = startAudit(changed);
    session.resume(false);
    expect(status()).toBe('Prêt à analyser cette page.');
    expect(shadow().querySelector<HTMLButtonElement>('[data-audit-stop]')!.disabled).toBe(false);
    session.resume(true);
    await settled();
    session.resume(true);
    expect(behavior.runChecks).toHaveBeenCalledTimes(1);
    expect(changed).not.toHaveBeenCalled();
    session.resume(false);
    expect(status()).toBe('Prêt à analyser cette page.');
    session.resume(true);
    await settled();
    session.resume(null);
    expect(status()).toContain('Analyse arrêtée');
    session.resume(false);
    expect(shadow().querySelector<HTMLButtonElement>('[data-audit-stop]')!.disabled).toBe(false);
    expect(changed).not.toHaveBeenCalled();
  });

  it('installe une seule session et un seul bouton malgré les activations répétées', () => {
    session = startAudit();
    const first = session;
    expect(startAudit()).toBe(first);
    expect(startAudit()).toBe(first);
    expect(document.querySelectorAll('[data-web-audit-root]')).toHaveLength(1);
    expect(shadow().querySelectorAll('[data-audit-launcher]')).toHaveLength(1);
    expect(behavior.runChecks).not.toHaveBeenCalled();
  });

  it('garde l’observation après un bilan vide et découvre une image ajoutée ensuite', async () => {
    document.body.innerHTML = '<p>Aucun défaut dans ce passage.</p>';
    begin();
    await settled();
    expect(status()).toBe('Analyse terminée · Suivi en direct');
    expect(rows()).toHaveLength(0);

    const image = document.createElement('img');
    document.body.append(image);
    await vi.waitFor(() => expect(rows()).toHaveLength(1), { interval: 5, timeout: 1500 });
    expect(status()).toContain('Suivi en direct');
    expect(currentMarks()).toHaveLength(1);
    expect(currentMarks()[0]!.target).toMatchObject({ kind: 'element', element: image });
  });

  it('retire une cible périmée dès la notification et avant le nouveau calcul', async () => {
    document.body.innerHTML = '<p>25%</p>';
    begin();
    await settled();
    expect(rows()).toHaveLength(1);
    const firstCount = behavior.runChecks.mock.calls.length;

    document.querySelector('p')!.textContent = '25\u00a0%';
    await vi.waitFor(() => expect(status()).toContain('Actualisation en cours'), { interval: 1, timeout: 300 });
    expect(rows()).toHaveLength(0);
    expect(currentMarks()).toHaveLength(0);
    expect(behavior.runChecks).toHaveBeenCalledTimes(firstCount);
    await settled();
    expect(status()).toBe('Analyse terminée · Suivi en direct');
  });

  it('réévalue les descendants lors du changement de langue d’un ancêtre', async () => {
    document.body.innerHTML = '<section lang="fr"><p>25%</p></section>';
    begin();
    await settled();
    expect(rows()).toHaveLength(1);

    document.querySelector('section')!.lang = 'en';
    await vi.waitFor(() => expect(status()).toContain('Actualisation en cours'), { interval: 1, timeout: 300 });
    expect(rows()).toHaveLength(0);
    expect(currentMarks()).toHaveLength(0);
    await settled();
    expect(status()).toBe('Analyse terminée · Suivi en direct');

    document.querySelector('section')!.lang = 'fr';
    await vi.waitFor(() => expect(rows()).toHaveLength(1), { interval: 5, timeout: 1500 });
  });

  it('préserve un résultat et son focus pendant le recalcul d’une autre zone', async () => {
    document.body.innerHTML = '<p id="stable">25%</p><p id="other">Texte correct</p>';
    begin();
    await settled();
    const unchanged = rows()[0]!;
    unchanged.focus();
    document.getElementById('other')!.textContent = 'Autre texte correct';
    await vi.waitFor(() => expect(status()).toContain('Actualisation en cours'), { interval: 1, timeout: 300 });
    expect(rows()[0]).toBe(unchanged);
    expect(shadow().activeElement).toBe(unchanged);
    await settled();
    expect(rows()[0]).toBe(unchanged);
    expect(shadow().activeElement).toBe(unchanged);
  });

  it('garde immédiatement un résultat valide si un paragraphe frère est ajouté à body', async () => {
    document.body.innerHTML = '<p id="stable">25%</p>';
    begin();
    await settled();
    const unchanged = rows()[0]!;
    const initialResult = currentMarks()[0]!;
    const initialScans = behavior.runChecks.mock.calls.length;

    const sibling = document.createElement('p');
    sibling.textContent = 'Nouveau passage correct';
    document.body.append(sibling);
    await vi.waitFor(() => expect(status()).toContain('Actualisation en cours'), { interval: 1, timeout: 300 });
    // L'ajout appartient à une autre zone : le résultat reste utilisable pendant
    // le délai de regroupement, avant même la publication du prochain calcul.
    expect(behavior.runChecks).toHaveBeenCalledTimes(initialScans);
    expect(initialResult.valid).toBe(true);
    expect(currentMarks()).toContain(initialResult);
    expect(rows()[0]).toBe(unchanged);
    await settled();
    expect(rows()[0]).toBe(unchanged);
  });

  it('publie les zones stables pendant des ajouts prolongés de frères à body', async () => {
    // Assez de blocs pour traverser de véritables pauses du moteur : les ajouts
    // ont lieu entre la capture des versions et la publication de l'analyse.
    document.body.innerHTML = '<p id="stable">25%</p>'
      + Array.from({ length: 500 }, (_, index) => `<p>Passage correct ${index}</p>`).join('');
    const stable = document.getElementById('stable')!;
    let additions = 0;
    const stream = setInterval(() => {
      const sibling = document.createElement('p');
      sibling.textContent = `Nouveau passage correct ${++additions}`;
      document.body.append(sibling);
    }, 5);
    try {
      begin();
      await vi.waitFor(() => {
        const published = currentMarks().find(result => result.target.kind === 'text' && result.target.block.root === stable);
        expect(published).toBeDefined();
        expect(published!.valid).toBe(true);
      }, { interval: 5, timeout: 2500 });
      expect(additions).toBeGreaterThan(1);
      expect(rows()).toHaveLength(1);
      expect(rows()[0]!.textContent).toContain('25%');
    } finally {
      clearInterval(stream);
    }
  });

  it('continue le suivi lorsque le panneau est fermé', async () => {
    document.body.innerHTML = '<p>Texte correct</p>';
    begin();
    await settled();
    shadow().querySelector<HTMLButtonElement>('[data-audit-launcher]')!.click();
    expect(shadow().querySelector<HTMLElement>('[data-audit-panel]')!.hidden).toBe(true);

    document.querySelector('p')!.textContent = '25%';
    await vi.waitFor(() => expect(currentMarks()).toHaveLength(1), { interval: 5, timeout: 1500 });
    expect(shadow().querySelector<HTMLElement>('[data-audit-panel]')!.hidden).toBe(true);
    session!.open();
    expect(rows()).toHaveLength(1);
    expect(status()).toContain('Suivi en direct');
  });

  it('arrête l’observation et permet une nouvelle analyse sans doublons', async () => {
    document.body.innerHTML = '<p>25%</p>';
    begin();
    await settled();
    shadow().querySelector<HTMLButtonElement>('[data-audit-stop]')!.click();
    expect(rows()).toHaveLength(0);
    expect(status()).toContain('Analyse arrêtée');
    expect(currentMarks()).toHaveLength(0);
    const scansAfterStop = behavior.runChecks.mock.calls.length;
    document.querySelector('p')!.textContent = '50%';
    await new Promise<void>(resolve => setTimeout(resolve, 110));
    expect(behavior.runChecks).toHaveBeenCalledTimes(scansAfterStop);
    expect(status()).toContain('Analyse arrêtée');

    analyzeButton().click();
    await settled();
    expect(rows()).toHaveLength(1);
    expect(currentMarks()[0]!.excerpt).toBe('50%');
    expect(document.querySelectorAll('[data-web-audit-root]')).toHaveLength(1);
  });

  it('ne repousse pas indéfiniment les actualisations sous un flux continu', async () => {
    document.body.innerHTML = '<p>Texte correct</p>';
    begin();
    await settled();
    const initialCount = behavior.runChecks.mock.calls.length;
    let changes = 0;
    const stream = setInterval(() => {
      document.querySelector('p')!.textContent = `Texte correct ${++changes}`;
    }, 20);
    try {
      await vi.waitFor(() => expect(behavior.runChecks.mock.calls.length).toBeGreaterThan(initialCount), { interval: 10, timeout: 1200 });
      // Les notifications continuent plus vite que le regroupement usuel de 80 ms.
      expect(changes).toBeGreaterThan(5);
      expect(rows()).toHaveLength(0);
    } finally {
      clearInterval(stream);
    }
  });
});

describe('calculs terminant après un changement de génération', () => {
  it('ne relance pas les zones encore instables si le rescan est désactivé pendant le calcul', async () => {
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    begin();
    session!.setAutoScan(false);
    pending.resolve({ results: [], coverage: { partial: false, limitations: [], usedLanguageFallback: false }, durationMs: 0, pending: true });
    await settled();
    expect(status()).toContain('La page a changé');
    await new Promise(resolve => setTimeout(resolve, 120));
    expect(behavior.runChecks).toHaveBeenCalledTimes(1);
    session!.setAutoScan(true);
    await settled();
    expect(behavior.runChecks).toHaveBeenCalledTimes(2);
  });

  it('termine un redémarrage demandé manuellement pendant un ancien calcul en mode manuel', async () => {
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    session = startAudit(undefined, { autoScan: false });
    session.analyze();
    session.stop();
    session.analyze();
    pending.resolve({ results: [], coverage: { partial: false, limitations: [], usedLanguageFallback: false }, durationMs: 0, pending: false });
    await settled();
    expect(behavior.runChecks).toHaveBeenCalledTimes(2);
    expect(status()).toContain('Suivi manuel');
  });

  it('ne réaffiche pas les catégories masquées quand une analyse différée se termine', async () => {
    document.body.innerHTML = '<p>25%</p><img>';
    const late = await realRunChecks(document, { sessionId: 100, version: 1 });
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    begin();
    session!.setFilters(NO_FILTERS);
    pending.resolve(late);
    await settled();
    expect(rows()).toHaveLength(0);
    expect(currentMarks()).toHaveLength(0);
    expect(status()).toBe('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
    session!.setFilters({ typography: false, images: true });
    expect(rows()).toHaveLength(1);
    expect(currentMarks().map(result => result.checkId)).toEqual(['IMG_ALT_ABSENT']);
  });

  it('refuse les doubles lancements pendant une analyse en cours', async () => {
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    begin();
    expect(analyzeButton().disabled).toBe(true);
    session!.analyze();
    session!.analyze();
    expect(behavior.runChecks).toHaveBeenCalledTimes(1);
    pending.resolve({ results: [], coverage: { partial: false, limitations: [], usedLanguageFallback: false }, durationMs: 0, pending: false });
    await settled();
  });

  it('ne republie pas un résultat encore valide après Arrêter et effacer', async () => {
    document.body.innerHTML = '<img>';
    const late = await realRunChecks(document, { sessionId: 100, version: 1 });
    expect(late.results).toHaveLength(1);
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    begin();
    const originalOptions = behavior.runChecks.mock.calls[0]![1];
    session!.stop();
    expect(originalOptions.cancelled!()).toBe(true);
    const publicationsAfterStop = behavior.updateMarks.mock.calls.length;
    pending.resolve(late);
    await Promise.resolve();
    await Promise.resolve();
    expect(rows()).toHaveLength(0);
    expect(status()).toContain('Analyse arrêtée');
    expect(behavior.updateMarks).toHaveBeenCalledTimes(publicationsAfterStop);
    expect(behavior.runChecks).toHaveBeenCalledTimes(1);
  });

  it('sérialise un redémarrage avant la fin de l’ancien calcul sans publier l’ancienne session', async () => {
    document.body.innerHTML = '<img>';
    const late = await realRunChecks(document, { sessionId: 100, version: 1 });
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    begin();
    const previousOptions = behavior.runChecks.mock.calls[0]![1];
    session!.stop();
    session!.analyze();
    expect(behavior.runChecks).toHaveBeenCalledTimes(1);
    expect(previousOptions.cancelled!()).toBe(true);
    pending.resolve(late);
    await Promise.resolve();
    await Promise.resolve();
    expect(rows()).toHaveLength(0);
    expect(status()).toBe('Analyse en cours…');
    await settled();
    expect(behavior.runChecks).toHaveBeenCalledTimes(2);
    const currentOptions = behavior.runChecks.mock.calls[1]![1];
    expect(currentOptions.sessionId).not.toBe(previousOptions.sessionId);
    expect(currentOptions.version).toBeGreaterThan(previousOptions.version);
    expect(currentMarks()).toHaveLength(1);
    expect(currentMarks()[0]!.sessionId).toBe(currentOptions.sessionId);
    expect(currentMarks()[0]!.sessionId).not.toBe(100);
  });

  it('ne recrée pas l’interface quand un calcul se termine après destruction', async () => {
    const pending = deferred<Scan>();
    behavior.runChecks.mockImplementationOnce(() => pending.promise);
    begin();
    session!.destroy();
    expect(document.querySelector('[data-web-audit-root]')).toBeNull();
    pending.resolve({ results: [], coverage: { partial: false, limitations: [], usedLanguageFallback: false }, durationMs: 0, pending: false });
    await Promise.resolve();
    await Promise.resolve();
    expect(document.querySelector('[data-web-audit-root]')).toBeNull();
    expect(behavior.destroyMarks).toHaveBeenCalledTimes(1);
    session = startAudit();
    expect(document.querySelectorAll('[data-web-audit-root]')).toHaveLength(1);
  });
});

it.each(['data-visible', 'id', 'aria-expanded'])('réanalyse après modification de %s', async attribute => {
  document.body.innerHTML = '<p>25%</p>';
  session = begin();
  await settled();
  const count = behavior.runChecks.mock.calls.length;
  document.querySelector('p')!.setAttribute(attribute, 'changed');
  await vi.waitFor(() => expect(behavior.runChecks.mock.calls.length).toBeGreaterThan(count));
  await settled();
  expect(rows()).toHaveLength(1);
});

it('arrête le suivi et les cadres sur erreur, conserve le message puis permet une reprise', async () => {
  document.body.innerHTML = '<p>25%</p>';
  const active = vi.fn();
  const stopFrames = vi.fn();
  behavior.runChecks.mockRejectedValueOnce(new Error('Lecture interrompue'));
  session = startAudit(active, { onStop: stopFrames });
  session.analyze();
  await settled();
  expect(session.getSnapshot().status).toBe('error');
  expect(status()).toContain('Lecture interrompue');
  expect(active.mock.calls).toEqual([[true], [false]]);
  expect(stopFrames).toHaveBeenCalledTimes(1);
  expect(behavior.clearMarks).toHaveBeenCalled();
  document.querySelector('p')!.textContent = '50%';
  await new Promise(resolve => setTimeout(resolve, 120));
  expect(behavior.runChecks).toHaveBeenCalledTimes(1);
  session.analyze();
  await settled();
  expect(session.getSnapshot().status).toBe('live');
  expect(rows()).toHaveLength(1);
});
