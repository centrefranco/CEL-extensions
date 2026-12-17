import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AuditResult, CheckId } from '../../src/core/types';
import { runChecks } from '../../src/core/run-checks';
import { isTargetValid, rangeForTarget } from '../../src/page/targets';

interface ExpectedResult {
  checkId: CheckId;
  target: {
    selector: string;
    text?: string;
    start?: number;
    end?: number;
    anchor?: number;
  };
}

interface FixtureCase {
  id: string;
  status: 'confirmed' | 'provisional';
  expected: ExpectedResult[];
}

interface FixtureExpectations {
  schemaVersion: number;
  offsetUnit: string;
  totals: {
    all: number;
    byCheck: Record<CheckId, number>;
    confirmed: Record<CheckId, number>;
    provisional: Record<CheckId, number>;
  };
  cases: FixtureCase[];
}

const html = readFileSync(resolve('tests/fixtures/cases.html'), 'utf8');
const expectations: FixtureExpectations = JSON.parse(readFileSync(resolve('tests/fixtures/expectations.json'), 'utf8'));
let results: AuditResult[] = [];

function sourceElement(result: AuditResult): Element {
  if (result.target.kind === 'text') return result.target.block.root;
  if (result.target.kind === 'element') return result.target.element;
  throw new Error('Les cas de départ ne produisent pas de cible multiple');
}

function caseId(result: AuditResult): string | null {
  return sourceElement(result).closest('[data-case]')?.getAttribute('data-case') ?? null;
}

function counts(values: readonly AuditResult[]): Record<CheckId, number> {
  return Object.fromEntries(Object.keys(expectations.totals.byCheck).map(id => [id, values.filter(result => result.checkId === id).length])) as Record<CheckId, number>;
}

beforeAll(async () => {
  // Utiliser le véritable document assure des cibles connectées et l’héritage CSS/lang.
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.documentElement.lang = parsed.documentElement.lang;
  document.head.innerHTML = parsed.head.innerHTML;
  document.body.innerHTML = parsed.body.innerHTML;
  const scan = await runChecks(document, { sessionId: 1, version: 1, checkIds: Object.keys(expectations.totals.byCheck) as CheckId[] });
  results = scan.results;
});

afterAll(() => {
  results = [];
  document.head.replaceChildren();
  document.body.replaceChildren();
  document.documentElement.removeAttribute('lang');
});

describe('pages de référence — attentes exactes issues de expectations.json', () => {
  it('correspond au schéma UTF-16 et couvre chaque cas du document', () => {
    expect(expectations.schemaVersion).toBe(1);
    expect(expectations.offsetUnit).toBe('UTF-16');
    const ids = Array.from(document.querySelectorAll('[data-case]'), node => node.getAttribute('data-case'));
    expect(ids).toEqual(expectations.cases.map(value => value.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  for (const reference of expectations.cases) {
    it(`${reference.status} : ${reference.id}`, () => {
      const actual = results.filter(result => caseId(result) === reference.id);
      expect(actual.map(result => result.checkId)).toEqual(reference.expected.map(result => result.checkId));
      expect(actual).toHaveLength(reference.expected.length);
      reference.expected.forEach((expected, index) => {
        const result = actual[index]!;
        const element = document.querySelector(expected.target.selector);
        expect(element).not.toBeNull();
        expect(sourceElement(result)).toBe(element);
        expect(result.sessionId).toBe(1);
        expect(result.version).toBe(1);
        expect(result.valid).toBe(true);
        expect(isTargetValid(result.target)).toBe(true);
        if (expected.target.text !== undefined) {
          expect(result.target.kind).toBe('text');
          if (result.target.kind !== 'text') throw new Error('Cible textuelle attendue');
          expect(result.target.block.text).toBe(expected.target.text);
          expect(result.target.start).toBe(expected.target.start);
          expect(result.target.end).toBe(expected.target.end);
          expect(result.target.anchor).toBe(expected.target.anchor);
          expect(result.excerpt.length).toBeGreaterThan(0);
          const range = rangeForTarget(result.target);
          expect(range).not.toBeNull();
          const start = expected.target.start!;
          const end = expected.target.end!;
          const marked = start === end
            ? expected.target.text.slice(expected.target.anchor!, expected.target.anchor! + 1)
            : expected.target.text.slice(start, end);
          expect(range!.toString()).toBe(marked);
        } else {
          expect(result.target.kind).toBe('element');
          expect(element!.localName).toBe('img');
        }
      });
    });
  }

  it('produit les totaux attendus, y compris pour les cas sans résultat', () => {
    expect(results).toHaveLength(expectations.totals.all);
    expect(counts(results)).toEqual(expectations.totals.byCheck);
    const statuses = new Map(expectations.cases.map(reference => [reference.id, reference.status]));
    expect(counts(results.filter(result => statuses.get(caseId(result)!) === 'confirmed'))).toEqual(expectations.totals.confirmed);
    expect(counts(results.filter(result => statuses.get(caseId(result)!) === 'provisional'))).toEqual(expectations.totals.provisional);
    expect(results.filter(result => caseId(result) === null)).toEqual([]);
  });

  it('attribue des identifiants distincts et un ordre de document continu', () => {
    expect(new Set(results.map(result => result.id)).size).toBe(results.length);
    expect(results.map(result => result.order)).toEqual(results.map((_, index) => index));
    for (let index = 1; index < results.length; index += 1) {
      const previous = sourceElement(results[index - 1]!);
      const current = sourceElement(results[index]!);
      if (previous !== current) expect(previous.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    }
  });
});
