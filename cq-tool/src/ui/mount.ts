import type { AuditFilters, AuditResult, CheckFamily, CheckId, SessionSnapshot } from '../core/types';
import { FAMILIES, isCheckVisible, readFilters, setCheckVisible, setFamilyVisible, visibleResults } from '../core/filters';
import { CHECKS, isErrorFinding } from '../core/registry';
import { ROOT_ATTRIBUTE } from '../page/exclusions';
import { CHECK_HELP, FAMILY_HELP } from './help';
import { createNavigation } from './navigation';
import styles from './styles.css?inline';

export interface PanelCallbacks {
  analyze: () => void;
  stop: () => void;
  select: (id: string, part?: number) => void;
  correct?: (id: string) => void;
  undo?: () => void;
  filtersChanged: (filters: AuditFilters) => void;
  autoScanChanged: (enabled: boolean) => void;
  excludeMediaFramesChanged?: (enabled: boolean) => void;
  imageAltsChanged?: (enabled: boolean) => void;
  headingLevelsChanged?: (enabled: boolean) => void;
  tabOrderChanged?: (enabled: boolean) => void;
}

export interface AuditUI {
  host: HTMLElement;
  panel: HTMLElement;
  update: (snapshot: SessionSnapshot) => void;
  open: () => void;
  revealTarget: () => void;
  destroy: () => void;
}

const node = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
};

export function mountPanel(callbacks: PanelCallbacks): AuditUI {
  const host = node('div');
  host.lang = 'fr';
  host.setAttribute(ROOT_ATTRIBUTE, '');
  host.style.setProperty('all', 'initial', 'important');
  host.style.setProperty('position', 'fixed', 'important');
  host.style.setProperty('inset', '0', 'important');
  host.style.setProperty('width', '0', 'important');
  host.style.setProperty('height', '0', 'important');
  host.style.setProperty('z-index', '2147483647', 'important');
  host.style.setProperty('pointer-events', 'none', 'important');
  const shadow = host.attachShadow({ mode: 'open' });
  const style = node('style');
  style.textContent = styles;

  const launcher = node('button', 'launcher');
  launcher.type = 'button';
  launcher.dataset.auditLauncher = '';
  const launcherName = (open: boolean) => {
    const label = open ? 'Replier l’inspecteur' : 'Ouvrir l’inspecteur front-end';
    launcher.setAttribute('aria-label', label);
    launcher.title = label;
  };
  launcherName(false);
  const symbol = node('span', 'code-icon', '‹/›');
  symbol.setAttribute('aria-hidden', 'true');
  const closeSymbol = node('span', 'close-icon', '×');
  closeSymbol.setAttribute('aria-hidden', 'true');
  launcher.append(symbol, closeSymbol);
  launcher.setAttribute('aria-controls', 'audit-panel');
  launcher.setAttribute('aria-expanded', 'false');

  const panel = node('section', 'panel');
  panel.id = 'audit-panel';
  panel.dataset.auditPanel = '';
  panel.setAttribute('aria-labelledby', 'audit-title');
  panel.hidden = true;
  const header = node('div', 'header');
  const heading = node('h2', undefined, 'Inspecteur front-end');
  heading.id = 'audit-title';
  const identity = node('div');
  const origin = node('p', 'origin', location.host || 'Fichier local');
  identity.append(heading, origin);
  header.append(symbol.cloneNode(true), identity);

  const body = node('div', 'body');
  const withHelp = (label: HTMLLabelElement, input: HTMLInputElement, key: string, name: string, explanation: string) => {
    const option = node('div', 'option');
    const row = node('div', 'option-row');
    const info = node('button', 'option-info', 'i');
    info.type = 'button';
    info.dataset.auditHelp = key;
    info.setAttribute('aria-label', `Aide · ${name}`);
    info.title = `Aide · ${name}`;
    const help = node('p', 'option-help', explanation);
    help.id = `audit-help-${key}`;
    help.hidden = true;
    info.setAttribute('aria-controls', help.id);
    info.setAttribute('aria-expanded', 'false');
    const description = input.getAttribute('aria-describedby');
    const setOpen = (open: boolean) => {
      help.hidden = !open;
      const describedBy = [description, open ? help.id : null].filter(Boolean).join(' ');
      if (describedBy) input.setAttribute('aria-describedby', describedBy);
      else input.removeAttribute('aria-describedby');
      info.setAttribute('aria-expanded', String(open));
    };
    info.addEventListener('click', () => setOpen(help.hidden));
    option.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !help.hidden) {
        event.preventDefault(); event.stopPropagation();
        setOpen(false); info.focus({ preventScroll: true });
      }
    });
    row.append(label, info); option.append(row, help);
    return option;
  };
  const tools = node('fieldset', 'tools');
  tools.append(node('legend', undefined, 'Superpositions sur la page'),
    node('p', 'hint', 'Activez un repère pour inspecter le DOM, même avant l’analyse.'));
  const altLabel = node('label', 'filter');
  const imageAlts = node('input');
  imageAlts.type = 'checkbox';
  imageAlts.dataset.auditImageAlts = '';
  imageAlts.addEventListener('change', () => callbacks.imageAltsChanged?.(imageAlts.checked));
  altLabel.append(imageAlts, node('span', undefined, 'Textes alternatifs des images'));
  const altLegend = node('p', 'alt-legend');
  altLegend.id = 'audit-alt-legend';
  altLegend.hidden = true;
  for (const [state, text] of [['missing', 'Attribut absent'], ['empty', 'Attribut vide'],
    ['short', 'Texte court (1 à 3 mots)'], ['text', 'Texte de plus de 3 mots']]) {
    altLegend.append(node('span', `alt-key ${state}`, text));
  }
  imageAlts.setAttribute('aria-describedby', altLegend.id);
  const altHint = node('p', 'preferences-hint', 'Un alt vide peut être intentionnel pour une image décorative. La longueur seule ne détermine pas la qualité du texte.');
  altHint.hidden = true;
  tools.append(withHelp(altLabel, imageAlts, 'image-alts', 'Textes alternatifs des images',
    'Affiche la valeur de l’attribut alt sur chaque image visible, y compris dans les iframes accessibles.'), altLegend, altHint);
  const headingLabel = node('label', 'filter');
  const headingLevels = node('input');
  headingLevels.type = 'checkbox';
  headingLevels.dataset.auditHeadingLevels = '';
  headingLevels.addEventListener('change', () => callbacks.headingLevelsChanged?.(headingLevels.checked));
  headingLabel.append(headingLevels, node('span', undefined, 'Niveaux de titres (H1–H6)'));
  tools.append(withHelp(headingLabel, headingLevels, 'heading-levels', 'Niveaux de titres (H1–H6)',
    'Affiche la balise h1 à h6 de chaque titre visible. Parcourez la page pour vérifier sa hiérarchie, y compris dans les iframes accessibles.'));
  const tabLabel = node('label', 'filter');
  const tabOrder = node('input'); tabOrder.type = 'checkbox'; tabOrder.dataset.auditTabOrderTool = '';
  tabOrder.addEventListener('change', () => callbacks.tabOrderChanged?.(tabOrder.checked));
  tabLabel.append(tabOrder, node('span', undefined, 'Ordre de tabulation'));
  tools.append(withHelp(tabLabel, tabOrder, 'tab-order', 'Ordre de tabulation',
    'Numérote les éléments selon le parcours estimé de la touche Tab et souligne le focus actuel. Chaque iframe a sa propre séquence. Les scripts, le Shadow DOM et les préférences du navigateur peuvent modifier le parcours réel.'));
  const filters = node('fieldset', 'filters');
  filters.append(node('legend', undefined, 'Règles affichées'),
    node('p', 'hint', 'Choisissez les signalements visibles dans la liste et sur la page. Les compteurs incluent les résultats masqués.'));
  let currentFilters = readFilters(null);
  const ruleInputs = new Map<CheckId, HTMLInputElement>();
  const counts = new Map<CheckId | CheckFamily, HTMLSpanElement>();
  const familyInputs = new Map<CheckFamily, { input: HTMLInputElement; label: HTMLLabelElement; text: HTMLSpanElement }>();
  const resetFilters = node('button', 'text-action', 'Afficher toutes les règles');
  resetFilters.type = 'button';
  resetFilters.addEventListener('click', () => {
    filtersChanged(readFilters(null));
    familyInputs.get(FAMILIES[0]!)?.input.focus();
  });
  filters.append(resetFilters);
  const counter = (key: CheckId | CheckFamily, input: HTMLInputElement) => {
    const count = node('span', 'filter-count', '0');
    count.id = `audit-count-${key}`;
    count.dataset.auditCount = key;
    input.setAttribute('aria-describedby', count.id);
    counts.set(key, count);
    return count;
  };
  const familyNames: Record<CheckFamily, string> = { typography: 'Typographie française', images: 'Images', structure: 'Structure du contenu',
    links: 'Liens et boutons', references: 'Identifiants et références', headings: 'Structure des titres', forms: 'Formulaires',
    responsive: 'Débordements responsive', content: 'Contenu provisoire', publication: 'Informations de publication', accessibility: 'Accessibilité et clavier' };
  for (const family of FAMILIES) {
    const checks = CHECKS.filter(check => check.family === family);
    const label = node('label', 'filter');
    const input = node('input');
    input.type = 'checkbox';
    input.checked = true;
    input.dataset.auditFilter = family;
    const text = node('span', 'filter-label', familyNames[family]);
    label.append(input, text, counter(checks.length === 1 ? checks[0]!.id : family, input));
    filters.append(withHelp(label, input, family, familyNames[family], FAMILY_HELP[family]));
    familyInputs.set(family, { input, label, text });
    input.addEventListener('change', () => filtersChanged(setFamilyVisible(currentFilters, family, input.checked)));
    if (checks.length === 1) {
      input.dataset.auditRule = checks[0]!.id; ruleInputs.set(checks[0]!.id, input);
    } else {
      const group = node('div', 'rule-filters');
      group.setAttribute('role', 'group'); group.setAttribute('aria-label', familyNames[family]);
      for (const check of checks) {
        const row = node('label', 'filter rule-filter');
        const option = node('input'); option.type = 'checkbox'; option.checked = true; option.dataset.auditRule = check.id;
        option.setAttribute('aria-label', check.label);
        const title = node('span', 'filter-label', check.label);
        if (check.custom) title.append(node('small', 'custom-rule', 'Règle personnalisée'));
        row.append(option, title, counter(check.id, option));
        group.append(withHelp(row, option, check.id, check.label, CHECK_HELP[check.id]));
        ruleInputs.set(check.id, option);
        option.addEventListener('change', () => filtersChanged(setCheckVisible(currentFilters, check.id, option.checked)));
      }
      const details = node('details', 'family-rules');
      const summary = node('summary', undefined, `${checks.length} règles`);
      summary.setAttribute('aria-label', `${familyNames[family]} · ${checks.length} règles`);
      details.append(summary, group);
      details.dataset.auditFamily = family;
      filters.append(details);
    }
  }
  const syncFilters = () => {
    resetFilters.hidden = CHECKS.every(check => isCheckVisible(check.id, currentFilters));
    for (const check of CHECKS) {
      const input = ruleInputs.get(check.id)!;
      input.checked = isCheckVisible(check.id, currentFilters);
    }
    for (const [family, entry] of familyInputs) {
      const available = CHECKS.filter(check => check.family === family);
      const enabled = available.map(check => isCheckVisible(check.id, currentFilters));
      entry.label.hidden = available.length === 0;
      entry.input.hidden = available.length === 0;
      entry.input.checked = enabled.length > 0 && enabled.every(Boolean);
      entry.input.indeterminate = enabled.some(Boolean) && !entry.input.checked;
      const text = familyNames[family];
      entry.text.textContent = text; entry.input.setAttribute('aria-label', text);
      const details = filters.querySelector<HTMLElement>(`[data-audit-family="${family}"]`);
      if (details) details.hidden = available.length === 0;
    }
  };
  const filtersChanged = (next: AuditFilters) => {
    currentFilters = next;
    syncFilters();
    selected = null;
    for (const row of rows.values()) row.button.removeAttribute('aria-current');
    callbacks.filtersChanged(readFilters(currentFilters));
  };
  const scanMode = node('label', 'filter');
  const autoScan = node('input');
  autoScan.type = 'checkbox';
  autoScan.checked = true;
  autoScan.dataset.auditAutoScan = '';
  autoScan.addEventListener('change', () => callbacks.autoScanChanged(autoScan.checked));
  scanMode.append(autoScan, node('span', undefined, 'Suivi automatique'));
  const preferencesHint = node('p', 'preferences-hint', 'Ces préférences sont aussi utilisées dans les nouveaux onglets.');
  const fallback = node('p', 'fallback', 'Français appliqué par défaut aux passages sans langue déclarée');
  fallback.dataset.auditFallback = '';
  fallback.hidden = true;
  const limitations = node('p', 'limitations');
  limitations.hidden = true;
  const commands = node('div', 'commands');
  const analyze = node('button', undefined, 'Analyser');
  analyze.type = 'button';
  analyze.dataset.auditAnalyze = '';
  const stop = node('button', 'stop', 'Arrêter et effacer');
  stop.type = 'button';
  stop.dataset.auditStop = '';
  stop.disabled = true;
  stop.title = 'Arrêter le suivi et retirer les résultats et les repères de cet onglet';
  commands.append(analyze);
  const undo = node('button', 'stop', 'Annuler la dernière correction');
  undo.type = 'button';
  undo.dataset.auditUndo = '';
  undo.disabled = true;
  undo.addEventListener('click', () => callbacks.undo?.());
  const footer = node('div', 'footer');
  footer.append(stop, undo);
  const status = node('p', 'status', 'Prêt à analyser cette page.');
  status.dataset.auditStatus = '';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  const list = node('ol', 'results');
  list.dataset.auditResults = '';
  list.setAttribute('aria-label', 'Signalements affichés');
  const filterView = node('div', 'body');
  const toolView = node('div', 'body');
  const frameOptions = node('fieldset', 'filters');
  frameOptions.append(node('legend', undefined, 'Iframes à vérifier'));
  const excludeLabel = node('label', 'filter');
  const excludeMediaFrames = node('input');
  excludeMediaFrames.type = 'checkbox';
  excludeMediaFrames.dataset.auditExcludeMediaFrames = '';
  excludeMediaFrames.addEventListener('change', () => callbacks.excludeMediaFramesChanged?.(excludeMediaFrames.checked));
  excludeLabel.append(excludeMediaFrames, node('span', undefined, 'Exclure les iframes H5P et médias'));
  frameOptions.append(withHelp(excludeLabel, excludeMediaFrames, 'exclude-media-frames', 'Exclure les iframes H5P et médias',
    'Ignore le contenu des iframes de lecentrefranco1.h5p.com et media.centrefran.co, ainsi que leurs cadres imbriqués. Leurs résultats et repères sont retirés. Décochez pour les inclure à nouveau; en suivi manuel, relancez l’analyse.'));
  filterView.append(frameOptions, filters, preferencesHint);
  toolView.append(tools, preferencesHint.cloneNode(true));
  const navigation = createNavigation({ results: body, filters: filterView, tools: toolView });
  const scanOption = withHelp(scanMode, autoScan, 'auto-scan', 'Suivi automatique',
    'Après la première analyse, actualise les résultats à chaque modification du DOM. Décochez pour relancer l’analyse à la demande.');
  scanOption.classList.add('scan-mode');
  commands.append(scanOption);
  const scope = node('div', 'scope');
  scope.append(node('span', 'scope-count', String(CHECKS.length)), node('h3', undefined, 'contrôles disponibles'),
    node('p', 'hint', 'HTML, accessibilité, affichage responsive et typographie française. L’analyse couvre aussi les iframes accessibles.'));
  const seeRules = node('button', 'text-action', 'Explorer les règles →');
  seeRules.type = 'button';
  seeRules.addEventListener('click', () => navigation.show('filters', true));
  scope.append(seeRules);
  const totals = node('div', 'totals');
  totals.hidden = true;
  const errorCount = node('strong');
  const reviewCount = node('strong');
  const errorsMetric = node('div', 'errors-metric');
  const reviewMetric = node('div', 'review-metric');
  const errorsLabel = node('span');
  errorsMetric.append(errorCount, errorsLabel);
  reviewMetric.append(reviewCount, node('span', undefined, 'À vérifier'));
  totals.setAttribute('aria-label', 'Signalements avant filtrage');
  const metricCaption = node('p', 'metric-caption', 'Totaux avant filtrage');
  totals.append(errorsMetric, reviewMetric, metricCaption);
  const clean = node('div', 'clean');
  clean.hidden = true;
  const checkmark = node('span', 'clean-symbol', '✓');
  checkmark.setAttribute('aria-hidden', 'true');
  clean.append(checkmark, node('h3', undefined, 'Aucun signalement dans les zones analysées'));
  const resultsHint = node('p', 'hint', 'Survolez un repère pour lire son explication. Sélectionnez un résultat pour le localiser.');
  body.append(scope, clean, totals, limitations, fallback, resultsHint, list);
  panel.append(header, commands, navigation.bar, status, body, filterView, toolView, footer);
  shadow.append(style, launcher, panel);

  let selected: string | null = null;
  let returnFocus: Element | null = null;
  const rows = new Map<string, { item: HTMLLIElement; button: HTMLButtonElement; message: HTMLSpanElement; excerpt: HTMLSpanElement;
    fix: HTMLButtonElement; secondList: HTMLButtonElement; actions: HTMLDivElement; context: HTMLSpanElement; level: HTMLSpanElement; detail: HTMLSpanElement }>();

  const open = () => {
    if (!panel.hidden) return;
    if (document.activeElement !== host) returnFocus = document.activeElement;
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    launcherName(true);
    (analyze.disabled ? navigation.bar.querySelector<HTMLElement>('[aria-selected="true"]') : analyze)?.focus({ preventScroll: true });
  };
  const hide = () => {
    if (panel.hidden) return;
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    launcherName(false);
    launcher.focus({ preventScroll: true });
  };
  launcher.addEventListener('click', () => panel.hidden ? open() : hide());
  shadow.addEventListener('keydown', event => {
    if (event instanceof KeyboardEvent && event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      event.stopPropagation();
      hide();
    }
  });
  analyze.addEventListener('click', () => {
    navigation.show('results');
    callbacks.analyze();
  });
  stop.addEventListener('click', callbacks.stop);

  const select = (id: string, part = 0) => {
    selected = id;
    for (const [rowId, row] of rows) {
      if (rowId === id) row.button.setAttribute('aria-current', 'true');
      else row.button.removeAttribute('aria-current');
    }
    if (part) callbacks.select(id, part);
    else callbacks.select(id);
  };

  const resultContext = (result: AuditResult) => [
    CHECKS.find(check => check.id === result.checkId)?.custom ? 'Règle personnalisée' : '',
    result.frameLabel ? `Iframe · ${result.frameLabel}` : '',
  ].filter(Boolean).join(' · ');

  const update = (snapshot: SessionSnapshot) => {
    const focusedBefore = shadow.activeElement;
    currentFilters = readFilters(snapshot.filters);
    syncFilters();
    const byRule = new Map<CheckId, number>();
    for (const result of snapshot.results) if (result.valid) byRule.set(result.checkId, (byRule.get(result.checkId) ?? 0) + 1);
    for (const [key, count] of counts) {
      const value = FAMILIES.includes(key as CheckFamily)
        ? CHECKS.filter(check => check.family === key).reduce((sum, check) => sum + (byRule.get(check.id) ?? 0), 0)
        : byRule.get(key as CheckId) ?? 0;
      count.textContent = String(value);
      count.setAttribute('aria-label', `${value} signalement${value > 1 ? 's' : ''}`);
      count.title = `${value} signalement${value > 1 ? 's' : ''} avant filtrage`;
    }
    autoScan.checked = snapshot.autoScan;
    excludeMediaFrames.checked = snapshot.excludeMediaFrames === true;
    imageAlts.checked = snapshot.showImageAlts === true;
    headingLevels.checked = snapshot.showHeadingLevels === true;
    tabOrder.checked = snapshot.showTabOrder === true;
    altLegend.hidden = altHint.hidden = !imageAlts.checked;
    const busy = snapshot.status === 'analyzing' || snapshot.status === 'updating' || snapshot.correcting === true;
    analyze.disabled = busy;
    undo.hidden = !snapshot.canUndo;
    undo.disabled = busy || !snapshot.canUndo;
    analyze.textContent = snapshot.status === 'idle' || snapshot.status === 'stopped' ? 'Analyser' : 'Réanalyser';
    stop.disabled = snapshot.status === 'stopped';
    fallback.hidden = !CHECKS.some(check => check.family === 'typography' && isCheckVisible(check.id, currentFilters)) || !snapshot.coverage.usedLanguageFallback;
    limitations.hidden = !snapshot.coverage.partial && snapshot.coverage.limitations.length === 0;
    limitations.textContent = [snapshot.coverage.partial ? 'Analyse partielle.' : '', ...snapshot.coverage.limitations].filter(Boolean).join(' ');
    status.dataset.error = String(snapshot.status === 'error');
    const results = visibleResults(snapshot.results, snapshot.filters);
    const count = results.length;
    const total = snapshot.results.filter(result => result.valid).length;
    const hidden = total - count;
    const hasSelectedChecks = CHECKS.some(check => isCheckVisible(check.id, currentFilters));
    clean.hidden = snapshot.status !== 'live' || total > 0 || snapshot.coverage.partial || !hasSelectedChecks;
    scope.hidden = snapshot.status !== 'idle' && snapshot.status !== 'stopped';
    totals.hidden = total === 0 || !scope.hidden;
    metricCaption.hidden = hidden === 0;
    resultsHint.hidden = !count;
    const errors = snapshot.results.filter(result => result.valid && isErrorFinding(result)).length;
    errorCount.textContent = String(errors);
    errorsLabel.textContent = errors > 1 ? 'Erreurs' : 'Erreur';
    reviewCount.textContent = String(total - errors);
    const summary = `${count} signalement${count > 1 ? 's' : ''} affiché${count > 1 ? 's' : ''} sur ${total}`;
    let announcement: string;
    status.dataset.state = snapshot.status;
    if (snapshot.status === 'analyzing') announcement = 'Analyse en cours…';
    else if (snapshot.status === 'updating') announcement = 'Actualisation en cours…';
    else if (snapshot.status === 'stopped') announcement = 'Analyse arrêtée. Résultats et repères effacés.';
    else if (snapshot.status === 'error') announcement = snapshot.error ?? 'Analyse interrompue. Réessayez.';
    else if (snapshot.status === 'outdated') announcement = 'La page a changé. Réanalysez pour actualiser les résultats.';
    else if (snapshot.status === 'idle') announcement = 'Prêt à analyser cette page.';
    else if (!hasSelectedChecks) announcement = 'Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.';
    else if (snapshot.coverage.partial) announcement = `Analyse partielle · ${summary}`;
    else if (hidden > 0) announcement = `${summary} · ${hidden} masqué${hidden > 1 ? 's' : ''} par les filtres.`;
    else if (!count) announcement = snapshot.autoScan ? 'Analyse terminée · Suivi en direct' : 'Analyse terminée · Suivi manuel';
    else announcement = `${count} signalement${count > 1 ? 's' : ''} · ${snapshot.autoScan ? 'Suivi en direct' : 'Suivi manuel'}`;
    if (snapshot.notice) announcement += ` ${snapshot.notice}`;

    const remaining = new Set(results.map(result => result.id));
    let focusedRemoved = false;
    for (const [id, row] of rows) {
      if (remaining.has(id)) continue;
      if (shadow.activeElement && row.item.contains(shadow.activeElement)) focusedRemoved = true;
      row.item.remove();
      rows.delete(id);
    }
    if (selected !== null && !remaining.has(selected)) {
      selected = null;
      if (snapshot.status === 'updating') announcement += ' Le résultat sélectionné a changé.';
    }

    if (status.textContent !== announcement) status.textContent = announcement;

    results.forEach((result, index) => {
      let row = rows.get(result.id);
      if (!row) {
        const item = node('li');
        const button = node('button', 'result');
        button.type = 'button';
        button.dataset.auditResult = result.id;
        button.dataset.auditCheck = result.checkId;
        const message = node('span', 'message');
        const excerpt = node('span', 'excerpt');
        const level = node('span', 'finding-level');
        const detail = node('span', 'finding-detail');
        const context = node('span', 'finding-context');
        button.append(level, context, message, excerpt, detail);
        button.addEventListener('click', () => select(result.id));
        const actions = node('div', 'result-actions');
        const fix = node('button', 'fix', 'Insérer l’espace insécable');
        fix.type = 'button'; fix.dataset.auditFix = result.id;
        fix.title = 'Insérer une espace insécable (U+00A0) dans la page';
        fix.addEventListener('click', () => callbacks.correct?.(result.id));
        const secondList = node('button', undefined, 'Voir la deuxième liste');
        secondList.type = 'button'; secondList.dataset.auditSecondList = result.id;
        secondList.addEventListener('click', () => select(result.id, 1));
        actions.append(fix, secondList);
        item.append(button, actions);
        row = { item, button, message, excerpt, fix, secondList, actions, context, level, detail };
        rows.set(result.id, row);
      }
      row.context.textContent = resultContext(result);
      row.context.hidden = !row.context.textContent;
      if (row.message.textContent !== result.message) row.message.textContent = result.message;
      if (row.excerpt.textContent !== result.excerpt) row.excerpt.textContent = result.excerpt;
      row.excerpt.hidden = result.excerpt.length === 0;
      const error = isErrorFinding(result);
      row.level.textContent = error ? 'Erreur détectée' : 'À vérifier';
      row.level.dataset.level = error ? 'error' : 'review';
      const explanation = result.detail ?? CHECK_HELP[result.checkId];
      if (row.detail.textContent !== explanation) row.detail.textContent = explanation;
      row.fix.hidden = result.fixId !== 'insert-nbsp';
      row.fix.disabled = busy;
      row.fix.setAttribute('aria-label', `Insérer l’espace insécable dans la page · ${result.excerpt}`);
      row.secondList.hidden = result.checkId !== 'STRUCT_CONSECUTIVE_UL' && result.checkId !== 'STRUCT_CONSECUTIVE_OL';
      row.actions.hidden = row.fix.hidden && row.secondList.hidden;
      const atPosition = list.children[index];
      if (atPosition !== row.item) list.insertBefore(row.item, atPosition ?? null);
    });
    if (focusedBefore instanceof HTMLElement && focusedBefore.isConnected && shadow.activeElement !== focusedBefore) {
      focusedBefore.focus({ preventScroll: true });
    }
    // Le résultat retiré ne reçoit pas un focus arbitraire sur un autre résultat.
    const disabledControl = focusedBefore instanceof HTMLButtonElement && focusedBefore.disabled;
    if ((focusedRemoved || disabledControl || (focusedBefore === undo && undo.hidden)) && !panel.hidden) {
      status.tabIndex = -1;
      status.focus({ preventScroll: true });
    }
  };

  syncFilters();
  document.documentElement.append(host);
  return {
    host,
    panel,
    update,
    open,
    revealTarget: hide,
    destroy: () => {
      const focused = document.activeElement === host;
      host.remove();
      if (focused && returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    },
  };
}
