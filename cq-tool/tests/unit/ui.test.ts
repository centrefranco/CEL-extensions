import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditResult, SessionSnapshot } from '../../src/core/types';
import { mountPanel, type AuditUI } from '../../src/ui/mount';
import { NO_FILTERS } from '../helpers/checks';

const mounted: AuditUI[] = [];
afterEach(() => {
  for (const ui of mounted.splice(0)) ui.destroy();
  document.body.replaceChildren();
});

const snapshot = (change: Partial<SessionSnapshot> = {}): SessionSnapshot => ({
  status: 'live', results: [], error: null,
  coverage: { partial: false, limitations: [], usedLanguageFallback: false },
  filters: { typography: true, images: true },
  autoScan: true,
  ...change,
});

const result = (id: string, excerpt = 'Aller à Montréal'): AuditResult => ({
  id, sessionId: 1, version: 1, checkId: 'FR_NBSP_A_GRAVE',
  message: 'Espace insécable après à',
  target: { kind: 'element', element: document.createElement('img'), expectedAlt: null },
  language: { tag: 'fr', isFrench: true, usedFallback: false },
  excerpt, order: 0, valid: true,
});

function setup() {
  const callbacks = { analyze: vi.fn(), stop: vi.fn(), select: vi.fn(), filtersChanged: vi.fn(), autoScanChanged: vi.fn(), excludeMediaFramesChanged: vi.fn(), imageAltsChanged: vi.fn(), correct: vi.fn(), undo: vi.fn() };
  const ui = mountPanel(callbacks);
  mounted.push(ui);
  const shadow = ui.host.shadowRoot!;
  const get = <T extends HTMLElement>(selector: string): T => shadow.querySelector<T>(selector)!;
  return { callbacks, ui, shadow, get };
}

describe('panneau du prototype', () => {
  it('offre une option distincte des filtres de résultats pour exclure les iframes H5P et médias', () => {
    const { ui, callbacks, get, shadow } = setup();
    const input = get<HTMLInputElement>('[data-audit-exclude-media-frames]');
    expect(input.checked).toBe(false);
    input.focus(); input.click();
    expect(callbacks.excludeMediaFramesChanged).toHaveBeenCalledWith(true);
    expect(callbacks.filtersChanged).not.toHaveBeenCalled();
    ui.update(snapshot({ excludeMediaFrames: true }));
    expect(input.checked).toBe(true);
    expect(shadow.activeElement).toBe(input);
    expect(shadow.textContent).toContain('lecentrefranco1.h5p.com');
    expect(shadow.textContent).toContain('media.centrefran.co');
  });

  it('affiche toutes les familles sans plan des titres, commande de périmètre ou export', () => {
    const { ui, get, shadow } = setup();
    ui.update(snapshot({ results: [{ ...result('qa'), checkId: 'BUTTON_NAME_MISSING', level: 'error', detail: 'Missing name' }] }));
    expect(get('[data-audit-filter="links"]').hidden).toBe(false);
    expect(get('[data-audit-result="qa"]').textContent).toContain('Erreur détectée');
    expect(shadow.querySelector('[data-audit-heading-map]')).toBeNull();
    expect(shadow.textContent).not.toContain('Plan des titres');
    expect(shadow.querySelector('[data-audit-front-end]')).toBeNull();
    expect(shadow.querySelector('[data-audit-export]')).toBeNull();
    expect(shadow.textContent).not.toContain('Exporter le rapport');
  });
  it('propose la correction explicite et l’annulation et garde le focus si le résultat disparaît', () => {
    const { ui, callbacks, get, shadow } = setup();
    ui.open();
    const fixable = { ...result('text'), fixId: 'insert-nbsp' };
    ui.update(snapshot({ results: [fixable], canUndo: true }));
    const fix = get<HTMLButtonElement>('[data-audit-fix="text"]');
    fix.focus(); fix.click();
    expect(callbacks.correct).toHaveBeenCalledWith('text');
    expect(callbacks.select).not.toHaveBeenCalled();
    get<HTMLButtonElement>('[data-audit-undo]').click();
    expect(callbacks.undo).toHaveBeenCalledTimes(1);
    ui.update(snapshot({ results: [fixable], canUndo: true, correcting: true }));
    expect(fix.disabled).toBe(true);
    expect(get<HTMLButtonElement>('[data-audit-undo]').disabled).toBe(true);
    ui.update(snapshot({ results: [], status: 'updating' }));
    expect(shadow.activeElement).toBe(get('[data-audit-status]'));
  });

  it('offre une navigation vers la deuxième liste et un filtre structure indépendant', () => {
    const { ui, callbacks, get } = setup();
    ui.update(snapshot({ results: [{ ...result('lists'), checkId: 'STRUCT_CONSECUTIVE_UL' }] }));
    get<HTMLButtonElement>('[data-audit-second-list="lists"]').click();
    expect(callbacks.select).toHaveBeenCalledWith('lists', 1);
    expect(get('[data-audit-count="STRUCT_CONSECUTIVE_UL"]').textContent).toBe('1');
    get<HTMLInputElement>('[data-audit-filter="structure"]').click();
    expect(callbacks.filtersChanged).toHaveBeenCalledWith({ typography: true, images: true, structure: false });
  });
  it('expose l’outil alt séparément des contrôles et conserve le focus pendant sa mise à jour', () => {
    const { ui, callbacks, get, shadow } = setup();
    ui.open();
    const input = get<HTMLInputElement>('[data-audit-image-alts]');
    expect(input.checked).toBe(false);
    input.focus(); input.click();
    expect(callbacks.imageAltsChanged).toHaveBeenCalledWith(true);
    expect(callbacks.analyze).not.toHaveBeenCalled();
    ui.update(snapshot({ showImageAlts: true }));
    expect(input.checked).toBe(true);
    expect(shadow.activeElement).toBe(input);
    expect(get('#audit-alt-legend').textContent).toContain('1 à 3 mots');
  });
  it('compte toutes les règles, y compris masquées et dans les iframes, sans compter les cibles invalidées', () => {
    const { ui, get, shadow, callbacks } = setup();
    ui.open();
    const percent = { ...result('percent'), checkId: 'FR_NBSP_PERCENT' as const };
    const a = result('a');
    const frame = { ...percent, id: 'frame', frameLabel: 'Cadre' };
    const current = snapshot({ results: [percent, frame, a, { ...percent, id: 'invalid', valid: false }] });
    ui.update(current);
    expect(shadow.querySelectorAll('[data-audit-rule]:not([hidden])')).toHaveLength(54);
    expect(get('[data-audit-count="FR_NBSP_PERCENT"]').textContent).toBe('2');
    expect(get('[data-audit-count="typography"]').textContent).toBe('3');
    const input = get<HTMLInputElement>('[data-audit-rule="FR_NBSP_PERCENT"]');
    input.focus();
    input.click();
    const filters = callbacks.filtersChanged.mock.lastCall![0];
    ui.update({ ...current, filters });
    expect(get<HTMLInputElement>('[data-audit-filter="typography"]').indeterminate).toBe(true);
    expect(get('[data-audit-results]').children).toHaveLength(1);
    expect(get('[data-audit-count="FR_NBSP_PERCENT"]').textContent).toBe('2');
    expect(get('[data-audit-status]').textContent).toContain('1 signalement affiché sur 3');
    expect(shadow.activeElement).toBe(input);
    ui.update({ ...current, filters, results: [...current.results, { ...percent, id: 'new' }] });
    expect(get('[data-audit-count="FR_NBSP_PERCENT"]').textContent).toBe('3');
    get<HTMLInputElement>('[data-audit-filter="typography"]').click();
    ui.update({ ...current, filters: callbacks.filtersChanged.mock.lastCall![0] });
    expect(get('[data-audit-results]').children).toHaveLength(3);
  });

  it('permet de réactiver une seule règle et distingue toutes les règles décochées', () => {
    const { ui, get, callbacks, shadow } = setup();
    ui.update(snapshot({ filters: NO_FILTERS }));
    get<HTMLInputElement>('[data-audit-rule="FR_NBSP_Y"]').click();
    ui.update(snapshot({ filters: callbacks.filtersChanged.mock.lastCall![0] }));
    expect(shadow.querySelectorAll('[data-audit-rule]:checked')).toHaveLength(1);
    get<HTMLInputElement>('[data-audit-rule="FR_NBSP_Y"]').click();
    ui.update(snapshot({ filters: callbacks.filtersChanged.mock.lastCall![0] }));
    expect(get('[data-audit-status]').textContent).toBe('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
  });
  it('propose le rescan automatique et garde Réanalyser disponible quand les résultats sont périmés', () => {
    const { callbacks, get, ui, shadow } = setup();
    ui.open();
    expect(shadow.textContent).not.toContain('Espaces vérifiées');
    expect(shadow.textContent).not.toContain('Page et iframes accessibles');
    expect(shadow.querySelector('[data-audit-close]')).toBeNull();
    const autoScan = get<HTMLInputElement>('[data-audit-auto-scan]');
    expect(autoScan.checked).toBe(true);
    autoScan.click();
    expect(callbacks.autoScanChanged).toHaveBeenCalledWith(false);
    ui.update(snapshot({ autoScan: false, status: 'outdated' }));
    expect(autoScan.checked).toBe(false);
    expect(get<HTMLButtonElement>('[data-audit-analyze]').disabled).toBe(false);
    expect(get('[data-audit-status]').textContent).toContain('Réanalysez pour actualiser les résultats');
  });

  it('propose les quatre combinaisons avec deux cases indépendantes et conserve leur focus', () => {
    const { callbacks, get, ui, shadow } = setup();
    ui.open();
    const typography = get<HTMLInputElement>('[data-audit-filter="typography"]');
    const images = get<HTMLInputElement>('[data-audit-filter="images"]');
    expect(typography.checked).toBe(true);
    expect(images.checked).toBe(true);
    typography.focus();
    typography.click();
    expect(callbacks.filtersChanged).toHaveBeenLastCalledWith({ typography: false, images: true });
    ui.update(snapshot({ filters: { typography: false, images: true } }));
    expect(shadow.activeElement).toBe(typography);
    images.click();
    expect(callbacks.filtersChanged).toHaveBeenLastCalledWith({ typography: false, images: false });
    typography.click();
    expect(callbacks.filtersChanged).toHaveBeenLastCalledWith({ typography: true, images: false });
    images.click();
    expect(callbacks.filtersChanged).toHaveBeenLastCalledWith({ typography: true, images: true });
  });

  it('distingue aucun type sélectionné et les problèmes masqués d’un bilan sans défaut', () => {
    const { ui, get } = setup();
    ui.update(snapshot({ filters: NO_FILTERS, results: [result('text')] }));
    expect(get('[data-audit-status]').textContent).toBe('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
    expect(get('[data-audit-results]').children).toHaveLength(0);
    ui.update(snapshot({ filters: { typography: false, images: true }, results: [result('text')],
      coverage: { partial: false, limitations: [], usedLanguageFallback: true } }));
    expect(get('[data-audit-status]').textContent).toContain('0 signalement affiché sur 1');
    expect(get('[data-audit-status]').textContent).toContain('masqué par les filtres');
    expect(get('[data-audit-fallback]').hidden).toBe(true);
  });

  it('s’ouvre depuis le bouton et se ferme avec Échap en conservant une page non modale', () => {
    const { get, shadow } = setup();
    const launcher = get<HTMLButtonElement>('[data-audit-launcher]');
    expect(launcher.getAttribute('aria-label')).toBe('Ouvrir l’inspecteur front-end');
    const panel = get<HTMLElement>('[data-audit-panel]');
    expect(panel.hidden).toBe(true);
    launcher.click();
    expect(panel.hidden).toBe(false);
    expect(launcher.getAttribute('aria-expanded')).toBe('true');
    expect(panel.getAttribute('aria-modal')).toBeNull();
    expect(shadow.querySelector('[data-audit-close]')).toBeNull();
    expect(shadow.activeElement).toBe(get('[data-audit-analyze]'));
    get('[data-audit-analyze]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(panel.hidden).toBe(true);
    expect(shadow.activeElement).toBe(launcher);
  });

  it('la fermeture du panneau ne déclenche pas l’arrêt et l’arrêt est une commande distincte', () => {
    const { ui, callbacks, get } = setup();
    ui.open();
    ui.update(snapshot());
    get<HTMLButtonElement>('[data-audit-stop]').click();
    expect(callbacks.stop).toHaveBeenCalledTimes(1);
    expect(get('[data-audit-panel]').hidden).toBe(false);
    get<HTMLButtonElement>('[data-audit-launcher]').click();
    expect(callbacks.stop).toHaveBeenCalledTimes(1);
  });

  it('libère la vue d’une cible masquée puis permet de rouvrir les mêmes résultats', () => {
    const { ui, get, shadow, callbacks } = setup();
    ui.open();
    ui.update(snapshot({ results: [result('same')] }));
    const button = get('[data-audit-result="same"]');
    ui.revealTarget();
    expect(get('[data-audit-panel]').hidden).toBe(true);
    expect(shadow.activeElement).toBe(get('[data-audit-launcher]'));
    expect(callbacks.stop).not.toHaveBeenCalled();
    ui.open();
    expect(get('[data-audit-result="same"]')).toBe(button);
  });

  it('empêche un double lancement pendant le traitement', () => {
    const { ui, callbacks, get } = setup();
    ui.update(snapshot({ status: 'analyzing' }));
    const analyze = get<HTMLButtonElement>('[data-audit-analyze]');
    expect(analyze.disabled).toBe(true);
    analyze.click();
    expect(callbacks.analyze).not.toHaveBeenCalled();
    expect(get('[data-audit-status]').textContent).toBe('Analyse en cours…');
    ui.update(snapshot({ status: 'live' }));
    analyze.click();
    expect(callbacks.analyze).toHaveBeenCalledTimes(1);
  });

  it('préserve le bouton et le focus d’un résultat inchangé pendant une actualisation', () => {
    const { ui, get, shadow } = setup();
    ui.open();
    ui.update(snapshot({ results: [result('first'), result('second')] }));
    const selected = get<HTMLButtonElement>('[data-audit-result="second"]');
    selected.click();
    selected.focus();
    ui.update(snapshot({ status: 'updating', results: [result('first'), result('second')] }));
    expect(get('[data-audit-result="second"]')).toBe(selected);
    expect(shadow.activeElement).toBe(selected);
    expect(selected.getAttribute('aria-current')).toBe('true');
    expect(get('[data-audit-status]').textContent).toBe('Actualisation en cours…');
  });

  it('insère du contenu non fiable comme texte et précise les règles personnalisées', () => {
    const { ui, get, shadow, callbacks } = setup();
    ui.update(snapshot({ results: [result('a', '<img src=x onerror="alert(1)">')] }));
    const button = get<HTMLButtonElement>('[data-audit-result="a"]');
    expect(button.textContent).toContain('Règle personnalisée');
    expect(button.textContent).toContain('<img src=x');
    expect(shadow.querySelector('img')).toBeNull();
    button.click();
    expect(callbacks.select).toHaveBeenCalledWith('a');
  });

  it('ne présente pas un zéro provisoire ou partiel comme un bilan réussi', () => {
    const { ui, get } = setup();
    ui.update(snapshot({ status: 'updating' }));
    expect(get('[data-audit-status]').textContent).not.toContain('Aucun signalement');
    ui.update(snapshot({ coverage: { partial: true, limitations: ['Une zone n’a pas été analysée.'], usedLanguageFallback: true } }));
    expect(get('[data-audit-status]').textContent).toContain('Analyse partielle');
    expect(get('[data-audit-fallback]').hidden).toBe(false);
    ui.update(snapshot({ status: 'error', error: 'Erreur de lecture.' }));
    expect(get('[data-audit-status]').textContent).toBe('Erreur de lecture.');
    expect(get('[data-audit-status]').dataset.error).toBe('true');
    ui.update(snapshot());
    expect(get('[data-audit-status]').textContent).toBe('Analyse terminée · Suivi en direct');
  });

  it('retire immédiatement de la liste les cibles invalidées et nettoie son interface', () => {
    const { ui, get } = setup();
    const invalid = { ...result('invalid'), valid: false };
    ui.update(snapshot({ results: [result('valid'), invalid] }));
    expect(get('[data-audit-results]').children).toHaveLength(1);
    ui.update(snapshot({ status: 'stopped' }));
    expect(get('[data-audit-results]').children).toHaveLength(0);
    expect(get<HTMLButtonElement>('[data-audit-stop]').disabled).toBe(true);
    ui.destroy();
    expect(ui.host.isConnected).toBe(false);
  });
});
