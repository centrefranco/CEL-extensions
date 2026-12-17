import { afterEach, expect, it, vi } from 'vitest';
import { createPageReadCache, isExcluded, ROOT_ATTRIBUTE } from '../../src/page/exclusions';
import { yieldToPage } from '../../src/page/yield';

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });

it.each([
  '<section><p>Visible <span>text</span></p><img></section>',
  '<section hidden><p style="visibility:visible">Hidden</p><img></section>',
  '<section style="display:none"><p>Hidden</p></section>',
  '<section style="visibility:hidden"><p style="visibility:visible">Hidden</p></section>',
  '<details><summary><span>Visible</span></summary><p>Hidden</p><details open><summary>Hidden</summary></details></details>',
  '<details open><summary>Visible</summary><details><summary>Visible</summary><p>Hidden</p></details></details>',
  '<section contenteditable><p>Private</p><p contenteditable="false"><span>Visible</span></p></section>',
  '<section contenteditable="true"><p contenteditable="invalid">Private</p><p contenteditable="FALSE">Visible</p></section>',
  '<code><span>Code</span><img></code><pre>Pre</pre><svg><text>SVG</text></svg>',
  `<section ${ROOT_ATTRIBUTE}><p>Extension</p><img></section>`,
])('conserve les exclusions héritées : %s', html => {
  document.body.innerHTML = html;
  const reads = createPageReadCache();
  for (const element of document.body.querySelectorAll('*')) {
    for (const kind of ['text', 'image'] as const) expect(reads.excluded(element, kind)).toBe(isExcluded(element, kind));
  }
});

it('lit les styles des ancêtres communs une seule fois par tranche', () => {
  document.body.innerHTML = `<section>${'<p><span>Text</span></p>'.repeat(100)}</section>`;
  const style = vi.fn(() => null);
  const reads = createPageReadCache(style);
  for (const element of document.body.querySelectorAll('*')) {
    reads.excluded(element);
    reads.excluded(element, 'image');
    reads.style(element);
  }
  expect(style).toHaveBeenCalledTimes(2 + document.body.querySelectorAll('*').length);
});

it('renouvelle les exclusions après une pause et relit toujours après libération', () => {
  document.body.innerHTML = '<section><p>Text</p></section>';
  const parent = document.querySelector('section')!, child = document.querySelector('p')!;
  const reads = createPageReadCache();
  expect(reads.excluded(child)).toBe(false);
  parent.hidden = true;
  reads.clear();
  expect(reads.excluded(child)).toBe(true);
  reads.release();
  parent.hidden = false;
  expect(reads.excluded(child)).toBe(false);
  parent.hidden = true;
  expect(reads.excluded(child)).toBe(true);
});

it('rend la main avec scheduler.yield quand il est disponible', async () => {
  const yieldTask = vi.fn(async () => {});
  await yieldToPage({ defaultView: { scheduler: { yield: yieldTask } } } as unknown as Document);
  expect(yieldTask).toHaveBeenCalledOnce();
});

it('garde un repli asynchrone sans scheduler', async () => {
  let resumed = false;
  const task = yieldToPage({ defaultView: null } as Document).then(() => { resumed = true; });
  expect(resumed).toBe(false);
  await task;
  expect(resumed).toBe(true);
});
