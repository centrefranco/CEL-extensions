import type { AuditResult, CheckId, Coverage } from './types';
import { CHECKS, TEXT_CHECKS } from './registry';
import { hasMissingAlt } from '../checks/images/alt-missing';
import { collectTextAsync, languageAt } from '../page/collect-text';
import { createPageReadCache, isExcluded } from '../page/exclusions';
import { isBlockValid } from '../page/targets';
import { yieldToPage } from '../page/yield';
import { DEFAULT_CHECK_IDS } from './config';
import { inspectFrontEnd } from '../checks/frontend/inspect';
import { FRONTEND_CHECKS } from '../checks/frontend/catalogue';
import { consecutiveUl, consecutiveOl, isConsecutiveListPair, listExcerpt } from '../checks/structure/consecutive-ul';

export interface RunOptions {
  sessionId: number;
  version: number;
  checkIds?: readonly CheckId[];
  cancelled?: () => boolean;
  revision?: (element: Element) => number;
}

export interface Scan {
  results: AuditResult[];
  coverage: Coverage;
  durationMs: number;
  pending: boolean;
}

const elementIds = new WeakMap<Element, number>();
let nextElementId = 1;
function elementId(element: Element): number {
  let id = elementIds.get(element);
  if (id === undefined) { id = nextElementId++; elementIds.set(element, id); }
  return id;
}

/** Le découpage laisse passer les clics et les notifications MutationObserver. */
export async function runChecks(document: Document, options: RunOptions): Promise<Scan> {
  const started = performance.now();
  const enabled = new Set(options.checkIds ?? DEFAULT_CHECK_IDS);
  const qualityEnabled = FRONTEND_CHECKS.some(check => enabled.has(check.id));
  const textChecks = TEXT_CHECKS.filter(check => enabled.has(check.id));
  const body = document.body ?? document.documentElement;
  const blocks = textChecks.length || enabled.has('CONTENT_PLACEHOLDER') ? await collectTextAsync(body, { version: options.version }, options.cancelled) : [];
  const revision = options.revision ?? (() => 0);
  const captured = new Map(blocks.map(block => [block, revision(block.root)]));
  const images = enabled.has('IMG_ALT_ABSENT')
    ? Array.from(document.querySelectorAll('img')).filter(image => !isExcluded(image, 'image'))
    : [];
  const imageRevisions = new Map(images.map(image => [image, revision(image)]));
  const results: AuditResult[] = [];
  const listRevisions = new WeakMap<AuditResult, readonly number[]>();
  let pending = false;
  let usedLanguageFallback = false;
  let chunkStart = performance.now();
  const reads = createPageReadCache();

  const yieldIfNeeded = async () => {
    if (performance.now() - chunkStart >= 8) {
      await yieldToPage(document);
      reads.clear();
      chunkStart = performance.now();
      return true;
    }
    return false;
  };

  for (const block of blocks) {
    if (options.cancelled?.()) break;
    if (revision(block.root) !== captured.get(block) || !isBlockValid(block, reads.excluded)) { pending = true; continue; }
    usedLanguageFallback ||= block.segments.some(segment => segment.language.usedFallback);
    const input = { text: block.text, languageAt: (offset: number) => languageAt(block, offset) };
    for (const check of textChecks) {
      for (const diagnostic of check.detect(input)) {
        const excerptStart = Math.max(0, diagnostic.anchor - 32);
        const excerptEnd = Math.min(block.text.length, diagnostic.anchor + 48);
        results.push({
          id: `${block.id}:${diagnostic.checkId}:${diagnostic.start}:${diagnostic.end}`,
          sessionId: options.sessionId,
          version: block.version,
          checkId: check.id,
          message: check.label,
          target: { kind: 'text', block, start: diagnostic.start, end: diagnostic.end, anchor: diagnostic.anchor },
          language: languageAt(block, diagnostic.anchor),
          excerpt: `${excerptStart > 0 ? '…' : ''}${block.text.slice(excerptStart, excerptEnd).replace(/\s+/gu, ' ')}${excerptEnd < block.text.length ? '…' : ''}`,
          order: 0,
          valid: true,
          ...(check.id.startsWith('FR_NBSP_') ? { fixId: 'insert-nbsp' } : {}),
        });
      }
    }
    await yieldIfNeeded();
  }

  for (const image of images) {
    if (options.cancelled?.()) break;
    if (revision(image) !== imageRevisions.get(image) || !image.isConnected) { pending = true; continue; }
    if (hasMissingAlt(image)) results.push({
      id: `image-${elementId(image)}`,
      sessionId: options.sessionId,
      version: options.version,
      checkId: 'IMG_ALT_ABSENT',
      message: CHECKS.find(check => check.id === 'IMG_ALT_ABSENT')?.label ?? 'Attribut alt absent',
      target: { kind: 'element', element: image, expectedAlt: null },
      language: null,
      excerpt: image.getAttribute('src')?.startsWith('data:') ? 'Image intégrée' : image.getAttribute('src') ?? 'Image',
      order: 0,
      valid: true,
    });
    await yieldIfNeeded();
  }

  if (enabled.has('STRUCT_CONSECUTIVE_UL') || enabled.has('STRUCT_CONSECUTIVE_OL')) for (const first of document.querySelectorAll('ul,ol')) {
    if (options.cancelled?.()) break;
    const check = first.tagName === 'UL' ? consecutiveUl : consecutiveOl;
    if (!enabled.has(check.id)) continue;
    const second = first.nextElementSibling;
    if (second && isConsecutiveListPair([first, second])) {
      const result: AuditResult = {
        id: `lists-${elementId(first)}-${elementId(second)}`, sessionId: options.sessionId, version: options.version,
        checkId: check.id, message: check.label, target: { kind: 'elements', elements: [first, second] },
        language: null, excerpt: [first, second].map((list, index) => `Liste ${index + 1} : ${listExcerpt(list)}`).join(' · '),
        order: 0, valid: true,
      };
      listRevisions.set(result, [revision(first), revision(second)]);
      results.push(result);
    }
    await yieldIfNeeded();
  }

  const inspection = qualityEnabled ? await inspectFrontEnd(document, blocks, {
    sessionId: options.sessionId, version: options.version, enabled, cancelled: options.cancelled ?? (() => false), yieldIfNeeded,
  }) : null;
  if (inspection) results.push(...inspection.results);

  // Une zone peut avoir changé pendant une pause : seule sa version capturée est publiable.
  const valid = results.filter(result => {
    if (result.target.kind === 'inspection') {
      const valid = result.target.element.isConnected && result.target.validate();
      if (!valid) pending = true;
      return valid;
    }
    if (result.target.kind === 'elements') {
      const valid = isConsecutiveListPair(result.target.elements)
        && result.target.elements.every((element, index) => revision(element) === listRevisions.get(result)?.[index]);
      if (!valid) pending = true;
      return valid;
    }
    const element = result.target.kind === 'text' ? result.target.block.root
      : result.target.kind === 'element' ? result.target.element : null;
    const original = result.target.kind === 'text' ? captured.get(result.target.block)
      : result.target.kind === 'element' ? imageRevisions.get(result.target.element as HTMLImageElement) : null;
    if (element && revision(element) !== original) { pending = true; return false; }
    return true;
  });
  const source = (result: AuditResult): Node => result.target.kind === 'text'
    ? result.target.block.segments[0]!.node
    : result.target.kind === 'element' || result.target.kind === 'inspection' ? result.target.element : result.target.kind === 'elements' ? result.target.elements[0]! : document.documentElement;
  valid.sort((a, b) => {
    const left = source(a);
    const right = source(b);
    if (left === right) {
      const offset = (result: AuditResult) => result.target.kind === 'text' ? result.target.anchor : 0;
      return offset(a) - offset(b) || a.checkId.localeCompare(b.checkId);
    }
    return left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
  valid.forEach((result, index) => { result.order = index; });
  return {
    results: valid,
    coverage: { partial: false, limitations: [], usedLanguageFallback },
    durationMs: performance.now() - started,
    pending,
  };
}
