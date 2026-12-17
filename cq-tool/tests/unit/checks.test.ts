import { describe, expect, it, vi } from 'vitest';
import type { CheckId, LanguageInfo, TextDiagnostic, TextInput } from '../../src/core/types';
import { CHECKS, TEXT_CHECKS } from '../../src/core/registry';
import { hasMissingAlt } from '../../src/checks/images/alt-missing';
import { REFERENCE_CHECK_IDS } from '../helpers/checks';

const FRENCH: LanguageInfo = { tag: 'fr-CA', isFrench: true, usedFallback: false };
const ENGLISH: LanguageInfo = { tag: 'en', isFrench: false, usedFallback: false };
const FALLBACK: LanguageInfo = { tag: null, isFrench: true, usedFallback: true };

function detect(text: string, languageAt: TextInput['languageAt'] = () => FRENCH): TextDiagnostic[] {
  return TEXT_CHECKS.filter(check => REFERENCE_CHECK_IDS.includes(check.id)).flatMap((check) => check.detect({ text, languageAt }));
}

describe('critères de détection confirmés — PLAN §3.3', () => {
  it.each<[string, CheckId[]]>([
    ['Attention:', ['FR_NBSP_COLON']],
    ['Attention :', ['FR_NBSP_COLON']],
    ['Attention\u00a0:', []],
    ['«Bonjour»', ['FR_NBSP_QUOTE_OPEN', 'FR_NBSP_QUOTE_CLOSE']],
    ['« Bonjour »', ['FR_NBSP_QUOTE_OPEN', 'FR_NBSP_QUOTE_CLOSE']],
    ['«\u00a0Bonjour\u00a0»', []],
    ['«\u00a0Bonjour »', ['FR_NBSP_QUOTE_CLOSE']],
    ['25%', ['FR_NBSP_PERCENT']],
    ['25 %', ['FR_NBSP_PERCENT']],
    ['7,5 %', ['FR_NBSP_PERCENT']],
    ['25\u00a0%', []],
    ['Aller à Montréal', ['FR_NBSP_A_GRAVE']],
    ['Aller à\u00a0Montréal', []],
    ['Il y retourne', ['FR_NBSP_Y']],
    ['Il y\u00a0retourne', []],
    ['Il s’y rend', []],
    ["Il s'y rend", []],
    ['Voilà', []],
    ['pays', []],
    ['Il a travaillé', []],
    ['à', []],
    ['y', []],
  ])('%s', (text, expected) => {
    expect(detect(text).map((result) => result.checkId)).toEqual(expected);
  });
});

describe('positions UTF-16 des séparateurs et des signes', () => {
  it.each<[string, TextDiagnostic[]]>([
    ['25%', [{ checkId: 'FR_NBSP_PERCENT', start: 2, end: 2, anchor: 2 }]],
    ['25  %', [{ checkId: 'FR_NBSP_PERCENT', start: 2, end: 4, anchor: 4 }]],
    ['« Bonjour »', [
      { checkId: 'FR_NBSP_QUOTE_OPEN', start: 1, end: 2, anchor: 0 },
      { checkId: 'FR_NBSP_QUOTE_CLOSE', start: 9, end: 10, anchor: 10 },
    ]],
    ['🚀 à Paris', [{ checkId: 'FR_NBSP_A_GRAVE', start: 4, end: 5, anchor: 3 }]],
    ['🚀 25%', [{ checkId: 'FR_NBSP_PERCENT', start: 5, end: 5, anchor: 5 }]],
  ])('%s', (text, expected) => {
    expect(detect(text)).toEqual(expected);
  });

  it('produit une occurrence pour chaque emplacement, même avec le même texte', () => {
    expect(detect('25% puis 25%')).toEqual([
      { checkId: 'FR_NBSP_PERCENT', start: 2, end: 2, anchor: 2 },
      { checkId: 'FR_NBSP_PERCENT', start: 11, end: 11, anchor: 11 },
    ]);
  });
});

describe('hypothèses provisoires du prototype — PLAN §3.4 et §9', () => {
  it.each(['Attention\u202f:', '«\u202fBonjour\u202f»', '25\u202f%', 'à\u202fMontréal', 'y\u202fretourne'])(
    'accepte U+202F : %s',
    (text) => expect(detect(text)).toEqual([]),
  );

  it.each(['25\t%', '25\n%', '25\r\n%', '25  %', '25\u00a0 %', '25 \u202f%'])(
    'regroupe le séparateur fautif en un résultat : %s',
    (text) => {
      const results = detect(text);
      expect(results).toHaveLength(1);
      expect(text.slice(results[0]!.start, results[0]!.end)).toBe(text.slice(2, -1));
    },
  );

  it.each(['àParis', 'yretourne', 'À Montréal', 'Y retourner', 'j’y retourne', 'n’y retourne', 'vas-y demain', 'jusqu’à Paris', 'sʼy rendre', 'x‑y ensuite', 'à   ', 'y\n', 'à !', 'y ?'])(
    'ne transforme pas un cas non retenu en règle supplémentaire : %s',
    (text) => expect(detect(text)).toEqual([]),
  );

  it('ne traite pas << et >> comme des guillemets français', () => {
    expect(detect('<< Bonjour >>')).toEqual([]);
  });

  it('respecte une frontière Unicode avant les mots isolés', () => {
    expect(detect('éà Paris 𐐀y retourne')).toEqual([]);
    expect(detect('« à Paris »').filter((result) => result.checkId === 'FR_NBSP_A_GRAVE')).toHaveLength(1);
  });

  it.each(['rabais%', 'abc25%', 'mot7,5%', '25 euros %'])(
    'exige un nombre avant le pourcentage : %s',
    (text) => expect(detect(text)).toEqual([]),
  );
});

describe('langue de chaque signe ou mot porteur de la règle', () => {
  it('exclut les passages non français', () => {
    expect(detect('Attention: «Bonjour» 25% à Montréal y retourne', () => ENGLISH)).toEqual([]);
  });

  it('applique le français de repli', () => {
    expect(detect('25%', () => FALLBACK)).toHaveLength(1);
  });

  it('utilise le contexte anglais après un à français sans analyser ce contexte', () => {
    const text = 'Voyage à New York 25%';
    expect(detect(text, (offset) => offset < 9 ? FRENCH : ENGLISH)).toEqual([
      { checkId: 'FR_NBSP_A_GRAVE', start: 8, end: 9, anchor: 7 },
    ]);
  });

  it('contrôle un signe français après un passage anglais', () => {
    expect(detect('Result:', (offset) => offset === 6 ? FRENCH : ENGLISH)).toEqual([
      { checkId: 'FR_NBSP_COLON', start: 6, end: 6, anchor: 6 },
    ]);
  });
});

describe('prévention des faux signalements techniques', () => {
  it.each([
    'https://exemple.ca:443/a%20b',
    'http://exemple.ca/?texte=25%',
    'mailto:contact@exemple.ca',
    'contact+25%@exemple.ca',
    'ftp://exemple.ca:21',
    'www.exemple.ca/a%20b',
    '12:30',
    '9:45',
    '23:59:59',
  ])('exclut %s', (text) => expect(detect(text)).toEqual([]));

  it('préserve la ponctuation éditoriale autour des contextes exclus', () => {
    expect(detect('Voir: https://exemple.ca et rabais de 25%').map((result) => result.checkId)).toEqual([
      'FR_NBSP_COLON',
      'FR_NBSP_PERCENT',
    ]);
  });
});

describe('images — présence de alt seulement', () => {
  it.each<[string, boolean]>([
    ['<img src="photo.jpg">', true],
    ['<img src="photo.jpg" alt="Une rivière">', false],
    ['<img src="decoration.png" alt="">', false],
    ['<img src="photo.jpg" title="Une rivière">', true],
    ['<img src="photo.jpg" aria-label="Une rivière">', true],
    ['<svg role="img"></svg>', false],
    ['<div role="img"></div>', false],
    ['<canvas></canvas>', false],
  ])('%s', (html, expected) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    expect(hasMissingAlt(root.firstElementChild!)).toBe(expected);
  });

  it('contrôle le img dans picture indépendamment de sa langue', () => {
    const root = document.createElement('picture');
    root.innerHTML = '<source srcset="photo.webp"><img src="photo.jpg" lang="en">';
    expect(hasMissingAlt(root.querySelector('source')!)).toBe(false);
    expect(hasMissingAlt(root.querySelector('img')!)).toBe(true);
  });
});

describe('catalogue commun', () => {
  it('expose 54 règles avec des identifiants distincts', () => {
    expect(CHECKS).toHaveLength(54);
    expect(new Set(CHECKS.map((check) => check.id)).size).toBe(54);
    expect(TEXT_CHECKS).toHaveLength(9);
    expect(CHECKS.map(check => check.id)).toContain('TARGET_SIZE');
    expect(CHECKS.map(check => check.id)).not.toContain('ID_DUPLICATE');
    expect(CHECKS.map(check => check.id)).not.toContain('IMG_SPACE_REVIEW');
    expect(CHECKS.filter((check) => check.custom).map((check) => check.id)).toEqual(['FR_NBSP_A_GRAVE', 'FR_NBSP_Y']);
  });
});

describe('lectures typographiques communes', () => {
  it('partage la recherche des URL entre les six règles du même passage', () => {
    const input = { text: 'https://exemple.test:443/25% Attention: «Bonjour» 25% Aller à Montréal Il y retourne', languageAt: () => FRENCH };
    const matches = vi.spyOn(String.prototype, 'matchAll');
    try {
      expect(TEXT_CHECKS.flatMap(check => check.detect(input))).toHaveLength(6);
      expect(matches).toHaveBeenCalledTimes(3);
    } finally { matches.mockRestore(); }
  });

  it('ne recherche pas les URL sans signe ou mot à contrôler', () => {
    const matches = vi.spyOn(String.prototype, 'matchAll');
    try {
      expect(TEXT_CHECKS.flatMap(check => check.detect({ text: 'Bonjour', languageAt: () => FRENCH }))).toEqual([]);
      expect(matches).not.toHaveBeenCalled();
    } finally { matches.mockRestore(); }
  });

  it('renouvelle les exclusions techniques si le texte du passage est remplacé', () => {
    const input = { text: 'https://exemple.test/25%', languageAt: () => FRENCH };
    expect(TEXT_CHECKS.flatMap(check => check.detect(input))).toEqual([]);
    input.text = '25%';
    expect(TEXT_CHECKS.flatMap(check => check.detect(input)).map(item => item.checkId)).toEqual(['FR_NBSP_PERCENT']);
    input.text = 'https://exemple.test/25%';
    expect(TEXT_CHECKS.flatMap(check => check.detect(input))).toEqual([]);
  });
});
