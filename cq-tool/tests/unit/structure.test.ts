import { afterEach, describe, expect, it } from 'vitest';
import { runChecks } from '../../src/core/run-checks';
import { isTargetValid } from '../../src/page/targets';
import { isCheckVisible, readFilters, setCheckVisible } from '../../src/core/filters';

afterEach(() => document.body.replaceChildren());
const scan = () => runChecks(document, { sessionId: 1, version: 1, checkIds: ['STRUCT_CONSECUTIVE_UL'] });

describe('listes à puces consécutives', () => {
  it.each([
    ['<ul><li>A</li></ul> \n<!-- commentaire --><ul><li>B</li></ul>', 1],
    ['<ul></ul><ul></ul><ul></ul>', 2],
    ['<ul></ul>Texte<ul></ul>', 0],
    ['<ul></ul><div></div><ul></ul>', 0],
    ['<ul></ul><ol></ol><ul></ul>', 0],
    ['<div><ul></ul></div><div><ul></ul></div>', 0],
    ['<ul hidden></ul><ul></ul>', 0],
    ['<div contenteditable="true"><ul></ul><ul></ul></div>', 0],
  ])('analyse %s : %s paire(s)', async (html, count) => {
    document.body.innerHTML = html as string;
    expect((await scan()).results).toHaveLength(count as number);
  });

  it('ignore les anciennes règles retirées et conserve le filtre de taille des cibles', () => {
    const filters = readFilters({ typography: true, images: true, rules: { ID_DUPLICATE: false, IMG_SPACE_REVIEW: false, TARGET_SIZE: false } });
    expect(filters.rules).toEqual({ TARGET_SIZE: false });
    expect(isCheckVisible('TARGET_SIZE', filters)).toBe(false);
    expect(isCheckVisible('TARGET_SIZE', setCheckVisible(filters, 'TARGET_SIZE', true))).toBe(true);
  });

  it('conserve les deux cibles et invalide la paire dès que leur succession change', async () => {
    document.body.innerHTML = '<ul><li>A</li></ul><ul><li>B</li></ul>';
    const [result] = (await scan()).results;
    expect(result!.target.kind).toBe('elements');
    expect(result!.excerpt).toContain('Liste 1 : A · Liste 2 : B');
    expect(isTargetValid(result!.target)).toBe(true);
    document.body.firstElementChild!.after(document.createTextNode('interruption'));
    expect(isTargetValid(result!.target)).toBe(false);
    expect((await scan()).results).toHaveLength(0);
  });

  it('garde un filtre de structure indépendant et compatible avec les anciennes préférences', () => {
    const old = readFilters({ typography: false, images: false });
    expect(isCheckVisible('STRUCT_CONSECUTIVE_UL', old)).toBe(true);
    const hidden = setCheckVisible(old, 'STRUCT_CONSECUTIVE_UL', false);
    expect(isCheckVisible('STRUCT_CONSECUTIVE_UL', hidden)).toBe(false);
    expect(hidden.typography).toBe(false);
    expect(hidden.images).toBe(false);
  });
});
