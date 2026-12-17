import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CheckId } from '../../src/core/types';
import { runChecks } from '../../src/core/run-checks';
import { isTargetValid } from '../../src/page/targets';
import { prepareNbsp } from '../../src/fixes/insert-nbsp';
import { isCheckVisible, readFilters, setCheckVisible } from '../../src/core/filters';
import { CHECKS } from '../../src/core/registry';
import { CHECK_HELP } from '../../src/ui/help';

beforeEach(() => { document.documentElement.lang = 'fr-CA'; document.body.replaceChildren(); });
afterEach(() => document.body.replaceChildren());
const scan = (...checkIds: CheckId[]) => runChecks(document, { sessionId: 1, version: 1, checkIds });

describe('conventions CQ de structure', () => {
  it('signale les styles sans les deux anciennes exceptions et sans modifier le document', async () => {
    document.body.innerHTML = '<p style="color:red">A</p><span style="white-space:nowrap">B</span>'
      + '<div class="d2l-cplus-layout"><p style="">C</p></div><strong style="font-size:18px">D</strong><em style="color:blue">E</em>'
      + '<p class="note">F</p><div style="color:red">G</div><p hidden style="color:red">H</p>';
    const original = document.body.innerHTML;
    const results = (await scan('CQ_INLINE_STYLE')).results;
    expect(results).toHaveLength(5);
    expect(results.every(result => result.level === 'review' && !result.fixId)).toBe(true);
    expect(document.body.innerHTML).toBe(original);
  });

  it.each<[CheckId, string]>([
    ['CQ_P_BR_START', '<p> <!-- x --><span><strong><br><br></strong></span>Texte</p>'],
    ['CQ_P_BR_END', '<p>Texte<em><br></em> <!-- x --></p>'],
    ['CQ_LI_BR_START', '<ul><li><span><br></span>Texte</li></ul>'],
    ['CQ_LI_BR_END', '<ol><li>Texte<br><br> </li></ol>'],
  ])('repère %s dans les enveloppes inline', async (id, html) => {
    document.body.innerHTML = html;
    const result = (await scan(id)).results[0]!;
    expect(result).toBeDefined();
    expect(isTargetValid(result.target)).toBe(true);
    document.querySelectorAll('br').forEach(br => br.remove());
    expect(isTargetValid(result.target)).toBe(false);
    expect((await scan(id)).results).toHaveLength(0);
  });

  it('préserve les br internes et ne traverse ni une image ni une liste imbriquée', async () => {
    document.body.innerHTML = '<p>Un<br>Deux</p><p><img alt=""> <br>Deux</p>'
      + '<ul><li>Un<ul><li>Deux<br></li></ul></li></ul>';
    const results = (await scan('CQ_P_BR_START', 'CQ_P_BR_END', 'CQ_LI_BR_START', 'CQ_LI_BR_END')).results;
    expect(results).toHaveLength(1);
    expect(results[0]!.checkId).toBe('CQ_LI_BR_END');
    expect(results[0]!.excerpt).toBe('Deux');
  });

  it.each([
    ['<ol><li>A</li></ol> <!-- x --> <ol start="4"><li>B</li></ol>', 1],
    ['<ol></ol><ol></ol><ol></ol>', 2],
    ['<ul></ul><ol></ol><ul></ul>', 0],
    ['<ol></ol><ul></ul><ol></ol>', 0],
    ['<ol></ol>Texte<ol></ol>', 0],
    ['<ol><li><ol></ol></li></ol>', 0],
    ['<ol hidden></ol><ol></ol>', 0],
  ])('listes de même type : %s', async (html, count) => {
    document.body.innerHTML = html as string;
    expect((await scan('STRUCT_CONSECUTIVE_UL', 'STRUCT_CONSECUTIVE_OL')).results).toHaveLength(count as number);
  });

  it('conserve les deux cibles ol et invalide leur succession', async () => {
    document.body.innerHTML = '<ol><li>A</li></ol><ol><li>B</li></ol>';
    const result = (await scan('STRUCT_CONSECUTIVE_OL')).results[0]!;
    expect(result.target.kind).toBe('elements');
    expect(isTargetValid(result.target)).toBe(true);
    document.querySelector('ol')!.after(document.createElement('p'));
    expect(isTargetValid(result.target)).toBe(false);
  });
});

describe('textes alternatifs CQ', () => {
  it.each([240, 241])('compte les caractères décodés et les caractères hors BMP : %s', async length => {
    document.body.innerHTML = `<img alt="${'&#233;'.repeat(length - 1)}😀">`;
    const results = (await scan('IMG_ALT_LONG')).results;
    expect(results).toHaveLength(length > 240 ? 1 : 0);
    if (results.length) expect(results[0]!.detail).toContain('241 caractères');
  });

  it('signale uniquement les deux libellés isolés, sans vider le alt', async () => {
    document.body.innerHTML = '<img alt="Décoratif"><img alt=" Décorative "><img alt=""><img>'
      + '<img alt="Motif décoratif représentant des feuilles"><img alt="décoratif">';
    const original = document.body.innerHTML;
    const results = (await scan('IMG_ALT_DECORATIVE')).results;
    expect(results).toHaveLength(2);
    expect(results.every(result => result.fixId === undefined)).toBe(true);
    expect(document.body.innerHTML).toBe(original);
    document.querySelector('img')!.setAttribute('alt', 'Une feuille');
    expect(isTargetValid(results[0]!.target)).toBe(false);
  });
});

describe('titres et taille calculée', () => {
  it('signale chaque h1 rendu et revalide quand le deuxième est masqué', async () => {
    document.body.innerHTML = '<h1>A</h1><h1>B</h1><h1 hidden>C</h1>';
    const results = (await scan('HEADING_H1_MULTIPLE')).results;
    expect(results).toHaveLength(2);
    document.querySelectorAll('h1')[1]!.hidden = true;
    expect(isTargetValid(results[0]!.target)).toBe(false);
    expect((await scan('HEADING_H1_MULTIPLE')).results).toHaveLength(0);
  });

  it('utilise les styles hérités et les unités calculées sans répéter les conteneurs', async () => {
    document.body.innerHTML = '<section style="font-size:10px"><div><p>Petit</p></div></section>'
      + '<p style="font-size:11.5px">Petit aussi</p><p style="font-size:12px">Accepté</p>'
      + '<p style="font-size:8pt">Petit en points</p><p style="font-size:10px" hidden>Masqué</p>'
      + '<code style="font-size:8px">Code</code><sup style="font-size:8px">2</sup><sub style="font-size:8px">2</sub>'
      + '<span role="img" style="font-size:8px">Icône</span><div contenteditable="true" style="font-size:8px">Édition</div>';
    const results = (await scan('TEXT_TOO_SMALL')).results;
    expect(results).toHaveLength(3);
    expect(results.map(result => result.excerpt)).toEqual(['Petit', 'Petit aussi', 'Petit en points']);
    document.querySelector('section')!.style.fontSize = '16px';
    expect(isTargetValid(results[0]!.target)).toBe(false);
  });
});

describe('médias et Creator+', () => {
  it.each([
    ['fullimg-v2CelMed', 'fullimage-123'], ['mediaImg-v2CelMed', 'image-123'],
  ])('compare les identifiants dans %s sans valider un UUID', async (parent, id) => {
    document.body.innerHTML = `<div class="${parent}"><img id="${id}" alt="Carte"><button data-target="#${id}">Plein écran</button></div>`;
    expect((await scan('FULLSCREEN_TARGET')).results).toHaveLength(0);
    document.querySelector('button')!.setAttribute('data-target', '#inexistant');
    const result = (await scan('FULLSCREEN_TARGET')).results[0]!;
    expect(result.detail).toContain(id);
    document.querySelector('button')!.setAttribute('data-target', `#${id}`);
    expect(isTargetValid(result.target)).toBe(false);
  });

  it('repère une cible absente, extérieure ou dupliquée sans confondre les composants imbriqués', async () => {
    document.body.innerHTML = '<img id="fullimage-outside" alt="">'
      + '<div class="fullimg-v2CelMed"><img id="fullimage-1" alt=""><button data-target="#fullimage-outside">A</button>'
      + '<div class="mediaImg-v2CelMed"><img id="image-2" alt=""><button data-target="#image-2">B</button></div></div>';
    expect((await scan('FULLSCREEN_TARGET')).results).toHaveLength(1);
    document.querySelector('button')!.setAttribute('data-target', '#fullimage-1');
    expect((await scan('FULLSCREEN_TARGET')).results).toHaveLength(0);
    document.body.insertAdjacentHTML('beforeend', '<span id="fullimage-1"></span>');
    expect((await scan('FULLSCREEN_TARGET')).results).toHaveLength(1);
    document.querySelector('.fullimg-v2CelMed > img')!.removeAttribute('id');
    expect((await scan('FULLSCREEN_TARGET')).results).toHaveLength(1);
  });

  it('distingue plusieurs médias correctement ciblés dans le même composant', async () => {
    document.body.innerHTML = '<div class="fullimg-v2CelMed"><img id="fullimage-a" alt=""><img id="fullimage-b" alt="">'
      + '<button data-target="#fullimage-a">A</button><button data-target="#fullimage-b">B</button></div>';
    expect((await scan('FULLSCREEN_TARGET')).results).toHaveLength(0);
  });

  it('limite les enveloppes insécables aux propriétés Creator+ reconnues', async () => {
    document.body.innerHTML = '<span class="mce-nbsp-wrap">&nbsp;</span>'
      + '<div class="d2l-element"><div class="d2l-tab-text-container">Titre<span class="mce-nbsp-wrap">&#160;</span></div>'
      + '<div class="d2l-card-content">&nbsp;<span class="mce-nbsp-wrap">Du texte</span><span class="mce-nbsp-wrap"> </span></div>'
      + '<div><span class="mce-nbsp-wrap">&nbsp;</span></div></div>';
    const result = (await scan('CPLUS_NBSP_WRAPPER')).results;
    expect(result).toHaveLength(1);
    expect(result[0]!.fixId).toBeUndefined();
    document.querySelector('.d2l-element')!.className = '';
    expect(isTargetValid(result[0]!.target)).toBe(false);
  });
});

describe('liens nouvel onglet', () => {
  it('vérifie un token noopener explicite en conservant la convention CQ', async () => {
    document.body.innerHTML = '<a target="_blank">A</a><a target="_BLANK" rel="noreferrer">B</a>'
      + '<a target="_blank" rel="NOOPENER noreferrer">C</a><a target="_self">D</a>'
      + '<a target="_blank" rel="not-noopener">E</a>';
    const results = (await scan('LINK_BLANK_NOOPENER')).results;
    expect(results).toHaveLength(3);
    document.querySelector('a')!.setAttribute('rel', 'noopener');
    expect(isTargetValid(results[0]!.target)).toBe(false);
  });
});

describe('typographie française supplémentaire', () => {
  it('repère les apostrophes françaises, y compris entre des balises et après décodage des entités', async () => {
    document.body.innerHTML = '<p>L<strong>&apos;</strong>élève d&#39;abord aujourd’hui</p>'
      + '<p lang="en">It\'s fine</p><code>l\'élève</code><input value="l\'élève">'
      + '<p>https://exemple.test/l\'élève</p><p contenteditable="true">l\'élève</p>';
    const results = (await scan('FR_APOSTROPHE_STRAIGHT')).results;
    expect(results).toHaveLength(2);
    expect(results.every(result => !result.fixId && prepareNbsp(result) === null)).toBe(true);
    const forged = { ...results[0]!, fixId: 'insert-nbsp' };
    expect(prepareNbsp(forged)).toBeNull();
    document.documentElement.lang = 'en';
    expect((await scan('FR_APOSTROPHE_STRAIGHT')).results).toHaveLength(0);
  });

  it('respecte la langue locale française et le repli sans langue', async () => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = '<p lang="fr">l\'élève</p><p>l\'élève</p>';
    expect((await scan('FR_APOSTROPHE_STRAIGHT')).results).toHaveLength(1);
    document.documentElement.removeAttribute('lang');
    const result = await scan('FR_APOSTROPHE_STRAIGHT');
    expect(result.results).toHaveLength(2);
    expect(result.coverage.usedLanguageFallback).toBe(true);
  });

  it.each<[CheckId, string, number]>([
    ['FR_NBSP_DOLLAR', '25$ 25 $ 7,50 $ 25\u00a0$ 25\u202f$ variable$ $25', 3],
    ['FR_NBSP_DASH', 'Chapitre– introduction', 1],
    ['FR_NBSP_DASH', 'Chapitre – introduction', 1],
    ['FR_NBSP_DASH', 'Chapitre\u00a0– introduction', 0],
    ['FR_NBSP_DASH', '10–20 10 – 20', 0],
    ['FR_NBSP_DASH', '– Dialogue', 0],
  ])('%s : %s', async (id, text, count) => {
    document.body.innerHTML = '<p></p>';
    document.querySelector('p')!.textContent = text;
    const results = (await scan(id)).results;
    expect(results).toHaveLength(count);
    expect(results.every(result => result.fixId === 'insert-nbsp')).toBe(true);
    document.documentElement.lang = 'en';
    expect((await scan(id)).results).toHaveLength(0);
  });
});

describe('intégration au catalogue', () => {
  it('documente tous les filtres et préserve leur compatibilité', () => {
    const old = readFilters({ typography: true, images: true });
    for (const check of CHECKS) {
      expect(CHECK_HELP[check.id]).toBeTruthy();
      expect(isCheckVisible(check.id, old)).toBe(true);
      expect(isCheckVisible(check.id, setCheckVisible(old, check.id, false))).toBe(false);
    }
  });

  it('respecte une annulation et exclut les contenus cachés', async () => {
    document.body.innerHTML = '<section hidden><p style="font-size:8px"><br>Texte<br></p><img alt="Décoratif"></section>';
    expect((await scan('CQ_INLINE_STYLE', 'CQ_P_BR_START', 'CQ_P_BR_END', 'TEXT_TOO_SMALL', 'IMG_ALT_DECORATIVE')).results).toHaveLength(0);
    expect((await runChecks(document, { sessionId: 1, version: 1, cancelled: () => true })).results).toHaveLength(0);
  });
});
