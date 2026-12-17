import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runChecks } from '../../src/core/run-checks';
import type { CheckId } from '../../src/core/types';
import { prepareNbsp } from '../../src/fixes/insert-nbsp';
import { applyFix } from '../../src/fixes/apply';
import { CorrectionHistory } from '../../src/fixes/history';

beforeEach(() => { document.documentElement.lang = 'fr'; });
afterEach(() => document.body.replaceChildren());
async function prepare(checkId: CheckId) {
  const result = (await runChecks(document, { sessionId: 1, version: 1 })).results.find(item => item.checkId === checkId)!;
  expect(result).toBeDefined();
  return prepareNbsp(result)!;
}

describe('correction individuelle et annulation des espaces insécables', () => {
  it.each<[CheckId, string, string]>([
    ['FR_NBSP_COLON', 'Attention:', 'Attention\u00a0:'],
    ['FR_NBSP_QUOTE_OPEN', '«Bonjour', '«\u00a0Bonjour'],
    ['FR_NBSP_QUOTE_CLOSE', 'Bonjour »', 'Bonjour\u00a0»'],
    ['FR_NBSP_PERCENT', '😀 25%', '😀 25\u00a0%'],
    ['FR_NBSP_A_GRAVE', 'Aller à \n Montréal', 'Aller à\u00a0Montréal'],
    ['FR_NBSP_Y', 'Il y retourne', 'Il y\u00a0retourne'],
    ['FR_NBSP_DOLLAR', '25 $', '25\u00a0$'],
    ['FR_NBSP_DASH', 'Chapitre – introduction', 'Chapitre\u00a0– introduction'],
  ])('corrige %s et restitue les caractères sources à l’annulation', async (check, text, expected) => {
    document.body.innerHTML = '<p></p>';
    document.querySelector('p')!.textContent = text;
    const history = new CorrectionHistory();
    const id = history.apply(await prepare(check));
    expect(id).toBeTruthy();
    expect(document.querySelector('p')!.textContent).toBe(expected);
    expect(history.undo(id!)).toBe(true);
    expect(document.querySelector('p')!.textContent).toBe(text);
    expect(history.undo(id!)).toBe(false);
  });

  it('préserve les balises, les nœuds et les écouteurs quand le séparateur traverse plusieurs éléments', async () => {
    document.body.innerHTML = '<p>25<span> </span><em> \t</em>%</p>';
    const span = document.querySelector('span')!, em = document.querySelector('em')!;
    const node = em.firstChild;
    const original = document.body.innerHTML;
    let clicks = 0;
    em.addEventListener('click', () => clicks++);
    const history = new CorrectionHistory();
    const id = history.apply(await prepare('FR_NBSP_PERCENT'))!;
    expect(document.querySelector('p')!.textContent).toBe('25\u00a0%');
    expect(document.querySelector('span')).toBe(span);
    expect(em.firstChild).toBe(node);
    em.click(); expect(clicks).toBe(1);
    expect(history.undo(id)).toBe(true);
    expect(document.body.innerHTML).toBe(original);
  });

  it('revalide la langue et les caractères avant toute écriture', async () => {
    document.body.innerHTML = '<p>25%</p>';
    const prepared = await prepare('FR_NBSP_PERCENT');
    document.querySelector('p')!.lang = 'en';
    expect(applyFix(prepared)).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('25%');
    document.querySelector('p')!.lang = 'fr';
    document.querySelector('p')!.textContent = '35%';
    expect(applyFix(prepared)).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('35%');
  });

  it('n’écrase pas une modification du site lors de l’annulation', async () => {
    document.body.innerHTML = '<p>25%</p>';
    const history = new CorrectionHistory();
    const id = history.apply(await prepare('FR_NBSP_PERCENT'))!;
    document.querySelector('p')!.firstChild!.textContent = '35\u00a0%';
    expect(history.undo(id)).toBe(false);
    expect(document.querySelector('p')!.textContent).toBe('35\u00a0%');
  });

  it('annule successivement deux corrections du même bloc dans l’ordre inverse', async () => {
    document.body.innerHTML = '<p>Prix: 25%</p>';
    const history = new CorrectionHistory();
    const first = history.apply(await prepare('FR_NBSP_COLON'))!;
    const second = history.apply(await prepare('FR_NBSP_PERCENT'))!;
    expect(history.undo(first)).toBe(false);
    expect(history.undo(second)).toBe(true);
    expect(document.querySelector('p')!.textContent).toBe('Prix\u00a0: 25%');
    expect(history.undo(first)).toBe(true);
    expect(document.querySelector('p')!.textContent).toBe('Prix: 25%');
  });

  it('refuse une annulation après remplacement des nœuds, même avec un texte identique', async () => {
    document.body.innerHTML = '<p>25%</p>';
    const history = new CorrectionHistory();
    const id = history.apply(await prepare('FR_NBSP_PERCENT'))!;
    document.querySelector('p')!.textContent = '25\u00a0%';
    expect(history.undo(id)).toBe(false);
  });
});
