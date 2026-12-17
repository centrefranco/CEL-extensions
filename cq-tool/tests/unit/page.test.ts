import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Target, TextBlock } from '../../src/core/types';
import { collectText, collectTextAsync, languageAt } from '../../src/page/collect-text';
import { isExcluded, isExtensionNode, ROOT_ATTRIBUTE } from '../../src/page/exclusions';
import { resolveLanguage } from '../../src/page/language';
import { isBlockValid, isTargetValid, rangeForTarget } from '../../src/page/targets';
import { nbspAGrave } from '../../src/checks/typography/nbsp-a-grave';
import { nbspPercent } from '../../src/checks/typography/nbsp-percent';

beforeEach(() => {
  document.documentElement.removeAttribute('lang');
  document.body.removeAttribute('lang');
  document.body.replaceChildren();
});

afterEach(() => {
  document.documentElement.removeAttribute('lang');
  document.body.removeAttribute('lang');
  document.body.replaceChildren();
});

function mount(html: string): HTMLElement {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

function firstBlock(html: string): TextBlock {
  const root = mount(html);
  const blocks = collectText(root, { version: 3 });
  expect(blocks).toHaveLength(1);
  return blocks[0]!;
}

function textTarget(block: TextBlock, start: number, end: number, anchor: number): Extract<Target, { kind: 'text' }> {
  return { kind: 'text', block, start, end, anchor };
}

describe('langue déclarée, héritée et repli', () => {
  it('partage le décodage d’une langue tout en relisant ses changements dans le DOM', () => {
    const root = mount('<p lang="fr-Latn-CA-u-nu-latn">25%</p>');
    const paragraph = root.querySelector('p')!;
    const locale = vi.spyOn(Intl, 'Locale');
    try {
      expect(resolveLanguage(paragraph).isFrench).toBe(true);
      expect(resolveLanguage(paragraph.firstChild!).isFrench).toBe(true);
      expect(locale).toHaveBeenCalledOnce();
      paragraph.lang = 'en';
      expect(resolveLanguage(paragraph).isFrench).toBe(false);
      paragraph.lang = 'fr_CA';
      expect(resolveLanguage(paragraph).usedFallback).toBe(true);
    } finally { locale.mockRestore(); }
  });

  it('ne laisse pas la modification d’un résultat altérer le cache de langues', () => {
    const root = mount('<p lang="fr">25%</p>');
    const first = resolveLanguage(root.firstElementChild!);
    first.isFrench = false;
    first.tag = 'en';
    expect(resolveLanguage(root.firstElementChild!)).toEqual({ tag: 'fr', isFrench: true, usedFallback: false });
  });

  it.each([
    ['fr', 'fr', true],
    ['fr-CA', 'fr-CA', true],
    ['fr-FR', 'fr-FR', true],
    ['FR-ca', 'fr-CA', true],
    ['en', 'en', false],
    ['es-MX', 'es-MX', false],
  ])('résout %s et sa casse', (attribute, tag, isFrench) => {
    const root = mount(`<section lang="${attribute}"><p><strong>Texte</strong></p></section>`);
    expect(resolveLanguage(root.querySelector('strong')!.firstChild!)).toEqual({
      tag, isFrench, usedFallback: false,
    });
  });

  it('retient la déclaration la plus proche à chaque passage', () => {
    const root = mount('<section lang="en"><p lang="fr-CA">Voyage <span lang="es">Madrid</span></p></section>');
    const paragraph = root.querySelector('p')!;
    expect(resolveLanguage(paragraph.firstChild!)).toEqual({ tag: 'fr-CA', isFrench: true, usedFallback: false });
    expect(resolveLanguage(root.querySelector('span')!.firstChild!)).toEqual({ tag: 'es', isFrench: false, usedFallback: false });
  });

  it('hérite de html lorsque les autres ancêtres ne déclarent rien', () => {
    document.documentElement.lang = 'en-CA';
    const root = mount('<p>Texte</p>');
    expect(resolveLanguage(root.querySelector('p')!)).toEqual({ tag: 'en-CA', isFrench: false, usedFallback: false });
  });

  it('applique le français par défaut en l’absence de déclaration', () => {
    const root = mount('<p>Texte</p>');
    expect(resolveLanguage(root.querySelector('p')!.firstChild!)).toEqual({ tag: null, isFrench: true, usedFallback: true });
  });

  it.each(['', '  ', 'not_a_language', 'fr_CA'])(
    'hypothèse provisoire : %s arrête l’héritage et déclenche le repli',
    (attribute) => {
      const root = mount(`<section lang="en"><p lang="${attribute}">Texte</p></section>`);
      expect(resolveLanguage(root.querySelector('p')!.firstChild!)).toEqual({ tag: null, isFrench: true, usedFallback: true });
    },
  );
});

describe('collecte et correspondance avec les caractères sources', () => {
  it('reconstitue un passage entre plusieurs balises sans modifier les nœuds', () => {
    const root = mount('<p lang="fr">Aller <strong>à</strong> <em>Montréal</em></p>');
    const original = root.innerHTML;
    const [block] = collectText(root, { version: 12 });
    expect(block!.text).toBe('Aller à Montréal');
    expect(block!.root).toBe(root.querySelector('p'));
    expect(block!.version).toBe(12);
    expect(block!.segments.map(segment => [segment.start, segment.end, segment.sourceStart, segment.sourceEnd])).toEqual([
      [0, 6, 0, 6], [6, 7, 0, 1], [7, 8, 0, 1], [8, 16, 0, 8],
    ]);
    expect(root.innerHTML).toBe(original);
  });

  it('garde les offsets UTF-16 quand un caractère occupe deux unités', () => {
    const block = firstBlock('<p lang="fr">🎉 <span>25</span>%</p>');
    expect(block.text).toBe('🎉 25%');
    expect(block.text.length).toBe(6);
    expect(block.segments.map(segment => [segment.start, segment.end])).toEqual([[0, 3], [3, 5], [5, 6]]);
    const [diagnostic] = nbspPercent.detect({ text: block.text, languageAt: offset => languageAt(block, offset) });
    expect(diagnostic).toEqual({ checkId: 'FR_NBSP_PERCENT', start: 5, end: 5, anchor: 5 });
    const range = rangeForTarget(textTarget(block, diagnostic!.start, diagnostic!.end, diagnostic!.anchor));
    expect(range!.toString()).toBe('%');
    expect(range!.startContainer).toBe(block.segments[2]!.node);
    expect(range!.startOffset).toBe(0);
  });

  it('conserve toutes les positions sources d’un séparateur réparti entre deux nœuds', () => {
    const block = firstBlock('<p lang="fr">25<span> </span><em> </em>%</p>');
    const [diagnostic] = nbspPercent.detect({ text: block.text, languageAt: offset => languageAt(block, offset) });
    expect(diagnostic).toEqual({ checkId: 'FR_NBSP_PERCENT', start: 2, end: 4, anchor: 4 });
    const range = rangeForTarget(textTarget(block, 2, 4, 4));
    expect(range!.toString()).toBe('  ');
    expect(range!.startContainer).toBe(block.segments[1]!.node);
    expect(range!.endContainer).toBe(block.segments[2]!.node);
    expect(range!.startOffset).toBe(0);
    expect(range!.endOffset).toBe(1);
  });

  it('conserve tabulations et retours HTML réductibles dans la correspondance DOM', () => {
    const block = firstBlock('<p lang="fr">Aller à\n\t Montréal</p>');
    expect(block.text).toBe('Aller à\n\t Montréal');
    const [diagnostic] = nbspAGrave.detect({ text: block.text, languageAt: offset => languageAt(block, offset) });
    expect(diagnostic).toEqual({ checkId: 'FR_NBSP_A_GRAVE', start: 7, end: 10, anchor: 6 });
    const range = rangeForTarget(textTarget(block, 7, 10, 6));
    expect(range!.toString()).toBe('\n\t ');
    expect(range!.startOffset).toBe(7);
    expect(range!.endOffset).toBe(10);
  });

  it('respecte les retours conservés par white-space: pre-line', () => {
    const root = mount('<p style="white-space: pre-line" lang="fr">Aller à\nMontréal</p>');
    const blocks = collectText(root);
    expect(blocks.map(block => block.text)).toEqual(['Aller à', 'Montréal']);
    expect(blocks[1]!.segments[0]!.sourceStart).toBe(8);
    expect(blocks[1]!.segments[0]!.sourceEnd).toBe(16);
    expect(blocks.flatMap(block => nbspAGrave.detect({ text: block.text, languageAt: offset => languageAt(block, offset) }))).toEqual([]);
  });

  it.each([
    '<p>Aller à</p><p>Montréal</p>',
    '<p>Aller à<br>Montréal</p>',
    '<table><tbody><tr><td>Aller à</td><td>Montréal</td></tr></tbody></table>',
    '<p>Aller à<code>ignoré</code>Montréal</p>',
    '<p>Aller à<span hidden>ignoré</span>Montréal</p>',
    '<p>Aller à<input value="ignoré">Montréal</p>',
    '<p>Aller à<span style="display:block">Montréal</span></p>',
  ])('ne crée pas de voisinage artificiel entre des zones indépendantes : %s', (html) => {
    const root = mount(`<section lang="fr">${html}</section>`);
    const blocks = collectText(root);
    expect(blocks.map(block => block.text)).toEqual(['Aller à', 'Montréal']);
    expect(blocks.flatMap(block => nbspAGrave.detect({ text: block.text, languageAt: offset => languageAt(block, offset) }))).toEqual([]);
  });

  it('annote les langues sans perdre le voisinage du texte', () => {
    const block = firstBlock('<p lang="fr">Voyage à <span lang="en">New York</span></p>');
    expect(block.text).toBe('Voyage à New York');
    expect(languageAt(block, 7)).toEqual({ tag: 'fr', isFrench: true, usedFallback: false });
    expect(languageAt(block, 9)).toEqual({ tag: 'en', isFrench: false, usedFallback: false });
    expect(nbspAGrave.detect({ text: block.text, languageAt: offset => languageAt(block, offset) })).toEqual([
      { checkId: 'FR_NBSP_A_GRAVE', start: 8, end: 9, anchor: 7 },
    ]);
  });

  it('conserve les identifiants des séquences inchangées entre deux collectes', () => {
    const root = mount('<p>Premier passage</p><p>Second passage</p>');
    const before = collectText(root, { version: 1 });
    const after = collectText(root, { version: 2 });
    expect(before.map(block => block.id)).toEqual(after.map(block => block.id));
    expect(before.map(block => block.version)).toEqual([1, 1]);
    expect(after.map(block => block.version)).toEqual([2, 2]);
  });
});

describe('exclusions proposées et visibilité', () => {
  it.each([
    '<p hidden>Texte</p>',
    '<section hidden><p>Texte</p></section>',
    '<p style="display:none">Texte</p>',
    '<section style="visibility:hidden"><p>Texte</p></section>',
    '<code>Texte</code>',
    '<pre>Texte</pre>',
    '<textarea>Texte</textarea>',
    '<script>Texte</script>',
    '<style>Texte</style>',
    '<div contenteditable="true"><span>Texte</span></div>',
    '<div contenteditable="plaintext-only"><span>Texte</span></div>',
  ])('exclut la zone concernée et ses descendants : %s', (html) => {
    const root = mount(html);
    const element = root.firstElementChild!.lastElementChild ?? root.firstElementChild!;
    expect(isExcluded(element)).toBe(true);
    expect(collectText(root)).toEqual([]);
  });

  it('exclut les SVG en ligne et leur texte technique', () => {
    const root = mount('<svg><text>25%</text></svg>');
    expect(isExcluded(root.querySelector('svg')!)).toBe(true);
    expect(collectText(root)).toEqual([]);
  });

  it('ne considère pas aria-hidden comme un masquage visuel', () => {
    const root = mount('<p aria-hidden="true">Texte</p>');
    expect(isExcluded(root.querySelector('p')!)).toBe(false);
    expect(collectText(root).map(block => block.text)).toEqual(['Texte']);
  });

  it('permet un passage explicitement non éditable hors d’un ancêtre éditable', () => {
    const root = mount('<p contenteditable="false">Texte</p>');
    expect(isExcluded(root.querySelector('p')!)).toBe(false);
    expect(collectText(root).map(block => block.text)).toEqual(['Texte']);
  });

  it('exclut l’interface de l’extension et tous ses descendants', () => {
    const root = mount(`<section ${ROOT_ATTRIBUTE}><p>Texte</p></section>`);
    const text = root.querySelector('p')!.firstChild!;
    expect(isExtensionNode(text)).toBe(true);
    expect(isExcluded(root.querySelector('p')!)).toBe(true);
    expect(collectText(root)).toEqual([]);
  });

  it('conserve le résumé visible d’un details fermé et exclut son contenu', () => {
    const root = mount('<details><summary>Résumé visible</summary><p>Texte masqué</p></details>');
    expect(isExcluded(root.querySelector('summary')!)).toBe(false);
    expect(isExcluded(root.querySelector('p')!)).toBe(true);
    expect(collectText(root).map(block => block.text)).toEqual(['Résumé visible']);
  });

  it('analyse le contenu d’un details ouvert', () => {
    const root = mount('<details open><summary>Résumé visible</summary><p>Texte visible</p></details>');
    expect(collectText(root).map(block => block.text)).toEqual(['Résumé visible', 'Texte visible']);
  });

  it('n’exclut pas une image uniquement parce qu’elle n’a pas encore de dimensions', () => {
    const root = mount('<img width="0" height="0">');
    expect(isExcluded(root.querySelector('img')!, 'image')).toBe(false);
  });
});

describe('résolution et invalidation des cibles', () => {
  it('localise l’espace ordinaire sans englober le mot', () => {
    const block = firstBlock('<p lang="fr">Aller <strong>à</strong> Montréal</p>');
    const target = textTarget(block, 7, 8, 6);
    expect(isTargetValid(target)).toBe(true);
    expect(rangeForTarget(target)!.toString()).toBe(' ');
    expect(rangeForTarget(target)!.startContainer).toBe(block.segments[2]!.node);
    expect(rangeForTarget(target)!.startOffset).toBe(0);
  });

  it('repère une espace absente sur le signe porteur situé dans un autre nœud', () => {
    const block = firstBlock('<p lang="fr"><span>25</span>%</p>');
    const range = rangeForTarget(textTarget(block, 2, 2, 2));
    expect(range!.toString()).toBe('%');
    expect(range!.startContainer).toBe(block.segments[1]!.node);
    expect(range!.startOffset).toBe(0);
    expect(range!.endOffset).toBe(1);
  });

  it.each([
    [-1, 1, 0],
    [0, 50, 0],
    [3, 2, 2],
    [3, 3, 3],
  ])('refuse une plage inexploitable %s/%s/%s', (start, end, anchor) => {
    const block = firstBlock('<p>25%</p>');
    expect(rangeForTarget(textTarget(block, start, end, anchor))).toBeNull();
  });

  it('invalide une cible dont le texte a changé', () => {
    const block = firstBlock('<p>25 %</p>');
    const target = textTarget(block, 2, 3, 3);
    block.segments[0]!.node.data = '25\u00a0%';
    expect(isBlockValid(block)).toBe(false);
    expect(isTargetValid(target)).toBe(false);
    expect(rangeForTarget(target)).toBeNull();
  });

  it('invalide une cible retirée du document', () => {
    const block = firstBlock('<p>25%</p>');
    const target = textTarget(block, 2, 2, 2);
    block.root.remove();
    expect(isTargetValid(target)).toBe(false);
    expect(rangeForTarget(target)).toBeNull();
  });

  it('invalide un nœud déplacé hors de son bloc même s’il reste attaché', () => {
    const block = firstBlock('<p><span>25</span>%</p>');
    document.body.append(block.segments[0]!.node);
    expect(block.segments[0]!.node.isConnected).toBe(true);
    expect(isBlockValid(block)).toBe(false);
  });

  it('invalide le contexte si les nœuds sources ont été réordonnés dans le bloc', () => {
    const block = firstBlock('<p><span>25</span>%</p>');
    block.root.append(block.root.firstChild!);
    expect(block.root.textContent).toBe('%25');
    expect(isBlockValid(block)).toBe(false);
    expect(rangeForTarget(textTarget(block, 2, 2, 2))).toBeNull();
  });

  it('invalide le contexte lorsqu’un nouveau texte sépare le mot de sa suite', () => {
    const block = firstBlock('<p lang="fr">Aller <strong>à</strong> Montréal</p>');
    block.root.insertBefore(document.createTextNode('x'), block.segments[2]!.node);
    expect(block.root.textContent).toBe('Aller àx Montréal');
    expect(isBlockValid(block)).toBe(false);
  });

  it('invalide une cible textuelle lorsque sa langue applicable a changé', () => {
    const block = firstBlock('<p lang="fr">25%</p>');
    block.root.setAttribute('lang', 'en');
    expect(isTargetValid(textTarget(block, 2, 2, 2))).toBe(false);
  });

  it('invalide une image dont alt est maintenant présent, même vide', () => {
    const root = mount('<img>');
    const image = root.querySelector('img')!;
    const target: Target = { kind: 'element', element: image, expectedAlt: null };
    expect(isTargetValid(target)).toBe(true);
    image.setAttribute('alt', '');
    expect(isTargetValid(target)).toBe(false);
  });

  it('invalide les cibles multiples si un élément disparaît', () => {
    const root = mount('<ul><li>Premier</li></ul><ul><li>Second</li></ul>');
    const lists = Array.from(root.querySelectorAll('ul'));
    const target: Target = { kind: 'elements', elements: lists };
    expect(isTargetValid(target)).toBe(true);
    lists[1]!.remove();
    expect(isTargetValid(target)).toBe(false);
    expect(isTargetValid({ kind: 'elements', elements: [] })).toBe(false);
  });
});


describe('collecte fractionnée', () => {
  it('préserve les blocs et les offsets du parcours synchrone', async () => {
    const root = mount('<p lang="fr">Aller <strong>à</strong> Montréal<br>25%</p><p lang="en">50%</p>');
    expect(await collectTextAsync(root, { version: 3 })).toEqual(collectText(root, { version: 3 }));
  });

  it('laisse passer un événement puis accepte une annulation pendant la collecte', async () => {
    const root = mount('<p>25%</p>');
    let elapsed = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed += 10);
    let cancelled = false;
    try {
      const collected = collectTextAsync(root, {}, () => cancelled);
      setTimeout(() => { cancelled = true; }, 0);
      expect(await collected).toEqual([]);
      expect(cancelled).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });

  it('n’émet pas une cible valide si son texte change pendant une pause', async () => {
    const root = mount('<p>25%</p><p>50%</p>');
    let elapsed = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed += 10);
    try {
      const collected = collectTextAsync(root, {
        style: element => {
          if (element === root.lastElementChild) root.firstElementChild!.textContent = 'Texte corrigé';
          return window.getComputedStyle(element);
        },
      });
      const blocks = await collected;
      expect(blocks.filter(block => isBlockValid(block)).map(block => block.text)).not.toContain('25%');
    } finally {
      clock.mockRestore();
    }
  });
});
