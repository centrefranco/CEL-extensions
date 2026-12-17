import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runChecks } from '../../src/core/run-checks';
import type { CheckId } from '../../src/core/types';
import { contrastFinding } from '../../src/checks/frontend/contrast';
import { isTargetValid } from '../../src/page/targets';

beforeEach(() => {
  document.documentElement.lang = 'en';
  document.documentElement.style.backgroundColor = 'white';
  document.head.innerHTML = '<title>Accessibility</title>';
  document.body.innerHTML = '<h1>Accessibility</h1>';
});
afterEach(() => { document.body.replaceChildren(); document.head.replaceChildren(); document.documentElement.removeAttribute('style'); vi.restoreAllMocks(); });
const scan = (id: CheckId) => runChecks(document, { sessionId: 1, version: 1, checkIds: [id] });

describe('nouveaux contrôles d’accessibilité', () => {
  it.each([[23, 24, 1], [24, 23, 1], [23.9, 40, 1], [24, 24, 0], [40, 40, 0], [0, 20, 0], [20, 0, 0]])(
    'dimensions de cible %s × %s : %s résultat(s)', async (width, height, count) => {
      document.body.innerHTML = '<button>Action</button>';
      vi.spyOn(document.querySelector('button')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, width, height));
      expect((await scan('TARGET_SIZE')).results).toHaveLength(count);
    });

  it('signale une petite cible isolée, quelle que soit la distance de ses voisines', async () => {
    document.body.innerHTML = '<button id="first">One</button><button id="second">Two</button>';
    let gap = 100;
    vi.spyOn(document.getElementById('first')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 20, 20));
    vi.spyOn(document.getElementById('second')!, 'getBoundingClientRect').mockImplementation(() => new DOMRect(40 + gap, 20, 20, 20));
    expect((await scan('TARGET_SIZE')).results).toHaveLength(2);
    gap = 0;
    expect((await scan('TARGET_SIZE')).results).toHaveLength(2);
    document.getElementById('second')!.remove();
    expect((await scan('TARGET_SIZE')).results).toHaveLength(1);
  });

  it('revalide les dimensions et exclut les cibles masquées, désactivées et les liens du texte courant', async () => {
    document.body.innerHTML = '<button id="small">Small</button><button disabled>Disabled</button><div role="button" aria-disabled="true">Disabled</div><button hidden>Hidden</button><div aria-hidden="true"><button>Hidden name</button></div><div inert><button>Inert</button></div><p><a href="/path" style="display:inline">Inline</a></p>';
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 10, 10));
    const results = (await scan('TARGET_SIZE')).results;
    expect(results).toHaveLength(1);
    expect(results[0]!.level).toBe('review');
    expect(isTargetValid(results[0]!.target)).toBe(true);
    vi.spyOn(document.getElementById('small')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 20, 24, 24));
    expect(isTargetValid(results[0]!.target)).toBe(false);
  });

  it.each<[CheckId, string, number]>([
    ['KEYBOARD_TABINDEX_POSITIVE', '<button tabindex="2">Open</button><button tabindex="0">Close</button>', 1],
    ['KEYBOARD_TABINDEX_POSITIVE', '<button tabindex="2" disabled>Open</button><div inert><button tabindex="1">Inert</button></div>', 0],
    ['KEYBOARD_CONTROL_UNREACHABLE', '<div role="button">Open</div><div role="button" tabindex="0">Close</div>', 1],
    ['KEYBOARD_CONTROL_UNREACHABLE', '<div role="tablist"><div role="tab" tabindex="0">One</div><div role="tab" tabindex="-1">Two</div></div>', 0],
    ['KEYBOARD_CONTROL_UNREACHABLE', '<div role="button" aria-disabled="true">Disabled</div>', 0],
    ['ARIA_HIDDEN_FOCUS', '<div aria-hidden="true"><button>Hidden name</button><a href="/path">Link</a></div>', 2],
    ['ARIA_HIDDEN_FOCUS', '<div aria-hidden="true"><button tabindex="-1">No tab</button><button disabled>Disabled</button></div>', 0],
    ['ARIA_HIDDEN_FOCUS', '<div aria-hidden="true" inert><button>Inert</button></div><div aria-hidden="true" hidden><button>Hidden</button></div>', 0],
    ['IFRAME_NAME_MISSING', '<iframe></iframe>', 1],
    ['IFRAME_NAME_MISSING', '<iframe title="Map"></iframe><iframe aria-label="Video"></iframe>', 0],
    ['IFRAME_NAME_MISSING', '<iframe hidden></iframe><iframe aria-hidden="true"></iframe><iframe inert></iframe>', 0],
    ['TABLE_HEADERS', '<table><tr><td>Name</td><td>Value</td></tr></table>', 1],
    ['TABLE_HEADERS', '<table><tr><th scope="col">Name</th><th scope="col">Value</th></tr><tr><td>A</td><td>B</td></tr></table>', 0],
    ['TABLE_HEADERS', '<table role="presentation"><tr><td>Layout</td></tr></table><table role="none"><tr><td>Layout</td></tr></table>', 0],
    ['TABLE_HEADERS', '<table><tr><th id="header">Name</th><td headers="missing">Value</td></tr></table>', 1],
    ['TABLE_HEADERS', '<table><tr><th id="header" scope="wrong">Name</th><td headers="header">Value</td></tr></table>', 1],
    ['TABLE_HEADERS', '<table><tr><th id="header">Name</th><td headers="header">Value</td></tr></table>', 0],
    ['PAGE_ZOOM_RESTRICTED', '<meta name="viewport" content="width=device-width, user-scalable=no">', 1],
    ['PAGE_ZOOM_RESTRICTED', '<meta name="VIEWPORT" content="maximum-scale=1.5">', 1],
    ['PAGE_ZOOM_RESTRICTED', '<meta name="viewport" content="maximum-scale=2, user-scalable=yes">', 0],
    ['PAGE_ZOOM_RESTRICTED', '<meta name="viewport" content="maximum-scale=-1">', 0],
    ['PAGE_ZOOM_RESTRICTED', '<meta name="viewport" content="maximum-scale=invalid">', 0],
  ])('%s : %s → %s', async (id, html, count) => {
    document.body.insertAdjacentHTML('beforeend', html);
    expect((await scan(id)).results).toHaveLength(count);
  });

  it('revalide le nom d’un cadre et les associations d’un tableau', async () => {
    document.body.insertAdjacentHTML('beforeend', '<iframe></iframe><table><tr><td>Value</td></tr></table>');
    const frame = (await scan('IFRAME_NAME_MISSING')).results[0]!;
    expect(isTargetValid(frame.target)).toBe(true);
    document.querySelector('iframe')!.title = 'Map';
    expect(isTargetValid(frame.target)).toBe(false);
    const table = (await scan('TABLE_HEADERS')).results[0]!;
    document.querySelector('tr')!.insertAdjacentHTML('afterbegin', '<th>Header</th>');
    expect(isTargetValid(table.target)).toBe(false);
  });


});

describe('mesure du contraste', () => {
  function text(css: string) {
    const element = document.createElement('p'); element.textContent = 'Visible text';
    element.style.cssText = `background-color:rgb(255,255,255);font:16px sans-serif;${css}`;
    document.body.append(element); return element;
  }
  it('mesure le ratio sur fond opaque et distingue les grands textes', async () => {
    const p = text('color:rgb(130,130,130)');
    expect(contrastFinding(p)?.kind).toBe('low');
    const finding = (await scan('TEXT_CONTRAST')).results[0]!;
    expect(finding.detail).toContain('seuil est de 4,5:1');
    p.style.fontSize = '24px';
    expect(contrastFinding(p)).toBeNull();
    expect(isTargetValid(finding.target)).toBe(false);
    p.style.color = 'rgb(0,0,0)'; p.style.fontSize = '16px';
    expect(contrastFinding(p)).toBeNull();
  });
  it.each(['background-image:linear-gradient(white,black)', 'opacity:0.5', 'color:rgba(130,130,130,0.5)', 'filter:blur(1px)'])('reste à vérifier pour %s', css => {
    const p = text(`color:rgb(0,0,0);${css}`);
    expect(contrastFinding(p)?.kind).toBe('review');
    expect(contrastFinding(p)?.detail).not.toMatch(/\d\.\d+:1/u);
  });
  it('ignore le texte invisible, les champs et le contenu éditable', () => {
    const p = text('color:white;opacity:0'); expect(contrastFinding(p)).toBeNull();
    p.style.opacity = '1'; p.contentEditable = 'true'; expect(contrastFinding(p)).toBeNull();
    document.body.innerHTML = '<textarea style="color:white;background:white">SECRET</textarea>';
    expect(contrastFinding(document.querySelector('textarea')!)).toBeNull();
  });
  it('n’utilise pas l’image d’un ancêtre masquée par un fond opaque local', () => {
    document.body.style.backgroundImage = 'linear-gradient(white,black)';
    const p = text('color:rgb(0,0,0)');
    expect(contrastFinding(p)).toBeNull();
  });
});
