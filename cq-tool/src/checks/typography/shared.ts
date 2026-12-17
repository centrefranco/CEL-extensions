import type { CheckId, TextDiagnostic, TextInput } from '../../core/types';

const SPACE = /\p{White_Space}/u;
const WORD = /[\p{L}\p{M}\p{N}_]/u;
const WORD_START = /[\p{L}\p{N}]/u;
const DECIMAL_DIGIT = /\p{Nd}/u;
const ATTACHMENT = /['’ʼ‘\-‐‑‒–]/u;

interface Span {
  start: number;
  end: number;
}

const technicalCache = new WeakMap<TextInput, { text: string; spans: Span[] }>();
function spansFor(input: TextInput): Span[] {
  const cached = technicalCache.get(input);
  if (cached?.text === input.text) return cached.spans;
  const spans = technicalSpans(input.text);
  technicalCache.set(input, { text: input.text, spans });
  return spans;
}

/** Garder les contextes techniques dans le texte, mais ne pas les diagnostiquer. */
export function technicalSpans(text: string): Span[] {
  const patterns = [
    /(?:\b(?:https?|ftp|file|mailto|tel|data):[^\s<>«»"]*|\bwww\.[^\s<>«»"]+)/giu,
    /[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+\.[\p{L}]{2,}/gu,
    /(?<![\p{L}\p{N}_])(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?![\p{L}\p{N}_])/gu,
  ];
  const spans = patterns.flatMap((pattern) =>
    Array.from(text.matchAll(pattern), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    })),
  ).sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Span[] = [];
  for (const span of spans) {
    const previous = merged.at(-1);
    if (previous && span.start <= previous.end) previous.end = Math.max(previous.end, span.end);
    else merged.push(span);
  }
  return merged;
}

function isTechnical(offset: number, spans: readonly Span[]): boolean {
  let lower = 0;
  let upper = spans.length - 1;
  while (lower <= upper) {
    const middle = (lower + upper) >>> 1;
    const span = spans[middle]!;
    if (offset < span.start) upper = middle - 1;
    else if (offset >= span.end) lower = middle + 1;
    else return true;
  }
  return false;
}

function characterAt(text: string, offset: number): string {
  const code = text.codePointAt(offset);
  return code === undefined ? '' : String.fromCodePoint(code);
}

function characterBefore(text: string, offset: number): string {
  if (offset <= 0) return '';
  const last = text.charCodeAt(offset - 1);
  const start = last >= 0xdc00 && last <= 0xdfff ? offset - 2 : offset - 1;
  return characterAt(text, Math.max(0, start));
}

function spaceBefore(text: string, offset: number): number {
  let start = offset;
  while (start > 0 && SPACE.test(text[start - 1]!)) start -= 1;
  return start;
}

function spaceAfter(text: string, offset: number): number {
  let end = offset;
  while (end < text.length && SPACE.test(text[end]!)) end += 1;
  return end;
}

/** Hypothèse du prototype : deux espaces acceptées, tout mélange sécable est fautif. */
function isNonBreaking(text: string): boolean {
  return /^[\u00a0\u202f]+$/u.test(text);
}

function mayCheck(input: TextInput, anchor: number, spans: readonly Span[]): boolean {
  return input.languageAt(anchor).isFrench && !isTechnical(anchor, spans);
}

function followsNumber(text: string, end: number): boolean {
  let start = end;
  let character = characterBefore(text, start);
  while (DECIMAL_DIGIT.test(character)) {
    start -= character.length;
    character = characterBefore(text, start);
  }
  if (start === end) return false;
  if ((character === ',' || character === '.') && DECIMAL_DIGIT.test(characterBefore(text, start - 1))) {
    start -= 1;
    character = characterBefore(text, start);
    while (DECIMAL_DIGIT.test(character)) {
      start -= character.length;
      character = characterBefore(text, start);
    }
  }
  return !WORD.test(character);
}

export function detectBeforeSign(
  input: TextInput,
  checkId: CheckId,
  sign: ':' | '»' | '%' | '$' | '–',
): TextDiagnostic[] {
  const diagnostics: TextDiagnostic[] = [];
  let anchor = input.text.indexOf(sign);
  if (anchor === -1) return diagnostics;
  const spans = spansFor(input);
  for (; anchor !== -1; anchor = input.text.indexOf(sign, anchor + 1)) {
    if (!mayCheck(input, anchor, spans)) continue;
    const start = spaceBefore(input.text, anchor);
    if (sign === ':' && (start === 0 || input.text[start - 1] === ':')) continue;
    if (sign === '%' || sign === '$') {
      // Le signe doit suivre un nombre, et non un identifiant tel que « abc25% ».
      if (!followsNumber(input.text, start)) continue;
    }
    if (sign === '–') {
      if (start === 0) continue;
      const next = spaceAfter(input.text, anchor + 1);
      if (DECIMAL_DIGIT.test(characterBefore(input.text, start)) && DECIMAL_DIGIT.test(characterAt(input.text, next))) continue;
    }
    if (isNonBreaking(input.text.slice(start, anchor))) continue;
    diagnostics.push({ checkId, start, end: anchor, anchor });
  }
  return diagnostics;
}

/** Une apostrophe droite entre lettres françaises; aucune correction automatique. */
export function detectStraightApostrophe(input: TextInput): TextDiagnostic[] {
  const results: TextDiagnostic[] = [];
  if (!input.text.includes("'")) return results;
  const spans = spansFor(input);
  for (const match of input.text.matchAll(/(?<=[\p{L}\p{M}])'(?=\p{L})/gu)) {
    const anchor = match.index;
    if (mayCheck(input, anchor, spans) && input.languageAt(anchor - 1).isFrench && input.languageAt(anchor + 1).isFrench) {
      results.push({ checkId: 'FR_APOSTROPHE_STRAIGHT', start: anchor, end: anchor + 1, anchor });
    }
  }
  return results;
}

export function detectAfterOpeningQuote(input: TextInput): TextDiagnostic[] {
  const diagnostics: TextDiagnostic[] = [];
  let anchor = input.text.indexOf('«');
  if (anchor === -1) return diagnostics;
  const spans = spansFor(input);
  for (; anchor !== -1; anchor = input.text.indexOf('«', anchor + 1)) {
    if (!mayCheck(input, anchor, spans)) continue;
    const start = anchor + 1;
    const end = spaceAfter(input.text, start);
    if (isNonBreaking(input.text.slice(start, end))) continue;
    diagnostics.push({ checkId: 'FR_NBSP_QUOTE_OPEN', start, end, anchor });
  }
  return diagnostics;
}

export function detectAfterIsolatedWord(
  input: TextInput,
  word: 'à' | 'y',
  checkId: CheckId,
): TextDiagnostic[] {
  const diagnostics: TextDiagnostic[] = [];
  let anchor = input.text.indexOf(word);
  if (anchor === -1) return diagnostics;
  const spans = spansFor(input);
  for (; anchor !== -1; anchor = input.text.indexOf(word, anchor + 1)) {
    if (!mayCheck(input, anchor, spans)) continue;
    const previous = characterBefore(input.text, anchor);
    if (WORD.test(previous) || ATTACHMENT.test(previous)) continue;
    const start = anchor + word.length;
    // Sans séparateur, « àParis » n'est pas interprété comme deux mots.
    if (WORD.test(characterAt(input.text, start))) continue;
    const end = spaceAfter(input.text, start);
    if (end === start || !WORD_START.test(characterAt(input.text, end))) continue;
    if (isNonBreaking(input.text.slice(start, end))) continue;
    diagnostics.push({ checkId, start, end, anchor });
  }
  return diagnostics;
}
