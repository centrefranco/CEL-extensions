import type { LanguageInfo, TextBlock, TextSegment } from '../core/types';
import { createPageReadCache, type StyleReader } from './exclusions';
import { resolveLanguage } from './language';
import { yieldToPage } from './yield';

const ids = new WeakMap<Node, number>();
let nextId = 1;
const nodeId = (node: Node): number => {
  let id = ids.get(node);
  if (id === undefined) { id = nextId++; ids.set(node, id); }
  return id;
};

const blockTags = new Set(['ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'CAPTION', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD', 'TR', 'UL']);

export interface CollectOptions {
  version?: number;
  style?: StyleReader;
}

/** Conserve les caractères et offsets sources, y compris les espaces HTML réductibles. */
function createCollector(root: Element, options: CollectOptions) {
  const reads = createPageReadCache(options.style);
  const style = reads.style;
  const blocks: TextBlock[] = [];
  let currentRoot = root;
  let text = '';
  let segments: TextSegment[] = [];

  const flush = () => {
    const first = segments[0];
    if (first && /\S/u.test(text)) {
      blocks.push({
        id: `text-${nodeId(first.node)}-${first.sourceStart}`,
        root: currentRoot,
        text,
        segments,
        version: options.version ?? 0,
        context: currentRoot.textContent ?? '',
      });
    }
    text = '';
    segments = [];
  };

  const add = (node: Text, from: number, to: number, language: LanguageInfo) => {
    if (from === to) return;
    const start = text.length;
    text += node.data.slice(from, to);
    segments.push({ start, end: text.length, node, sourceStart: from, sourceEnd: to, language });
  };

  function* walk(node: Node): Generator<void, void, void> {
    yield;
    if (node.nodeType === 3) {
      const source = node as Text;
      const parent = source.parentElement;
      if (!parent) return;
      const language = resolveLanguage(source);
      const whiteSpace = style(parent)?.whiteSpace ?? '';
      if (['pre', 'pre-wrap', 'pre-line', 'break-spaces'].includes(whiteSpace)) {
        let from = 0;
        for (const match of source.data.matchAll(/\r\n|[\r\n]/g)) {
          add(source, from, match.index, language);
          flush();
          from = match.index + match[0].length;
        }
        add(source, from, source.length, language);
      } else {
        add(source, 0, source.length, language);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.tagName === 'DETAILS' && !element.hasAttribute('open')) {
      flush();
      const summary = Array.from(element.children).find(child => child.tagName === 'SUMMARY');
      if (summary) yield* walk(summary);
      flush();
      return;
    }
    if (reads.excluded(element) || element.tagName === 'BR' || element.tagName === 'IMG') {
      flush();
      return;
    }
    const display = style(element)?.display;
    const boundary = display
      ? /^(block|flow-root|flex|grid|table|list-item|inline-block|inline-flex|inline-grid)/.test(display)
      : blockTags.has(element.tagName);
    const previousRoot = currentRoot;
    if (boundary) { flush(); currentRoot = element; }
    for (const child of element.childNodes) yield* walk(child);
    if (boundary) { flush(); currentRoot = previousRoot; }
  };

  return {
    steps: walk(root),
    invalidateStyles: reads.clear,
    finish: () => { flush(); return blocks; },
  };
}

export function collectText(root: Element, options: CollectOptions = {}): TextBlock[] {
  const collector = createCollector(root, options);
  for (const _step of collector.steps) { /* Parcours synchrone pour les petits documents et les tests. */ }
  return collector.finish();
}

/** Partage le parcours synchrone, avec pauses et annulation entre les nœuds. */
export async function collectTextAsync(root: Element, options: CollectOptions = {}, cancelled: () => boolean = () => false): Promise<TextBlock[]> {
  const collector = createCollector(root, options);
  let started = performance.now();
  for (const _step of collector.steps) {
    if (cancelled()) return [];
    if (performance.now() - started >= 8) {
      await yieldToPage(root.ownerDocument);
      if (cancelled()) return [];
      // Une mutation pendant la pause peut changer la visibilité ou les frontières des blocs.
      collector.invalidateStyles();
      started = performance.now();
    }
  }
  return collector.finish();
}

export function languageAt(block: TextBlock, offset: number): LanguageInfo {
  return block.segments.find(segment => offset >= segment.start && offset < segment.end)?.language
    ?? { tag: null, isFrench: true, usedFallback: true };
}
