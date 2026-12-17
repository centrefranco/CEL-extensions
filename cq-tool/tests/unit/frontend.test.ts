import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runChecks } from '../../src/core/run-checks';
import type { CheckId } from '../../src/core/types';
import { isTargetValid } from '../../src/page/targets';

beforeEach(() => { document.documentElement.lang = 'en'; document.head.innerHTML = '<title>Reference</title>'; document.body.innerHTML = '<h1>Reference</h1>'; });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); document.body.replaceChildren(); document.head.replaceChildren(); });
const scan = (id: CheckId) => runChecks(document, { sessionId: 1, version: 1, checkIds: [id] });

describe('contrôles front-end locaux', () => {
  it.each<[CheckId, string, number]>([
    ['LINK_ANCHOR_MISSING', '<a href="#missing">Go</a>', 1],
    ['LINK_ANCHOR_MISSING', '<a href="#caf%C3%A9">Go</a><div id="café"></div><a href="#top">Top</a><a href="https://other.test/#missing">Other</a>', 0],
    ['LINK_ANCHOR_MISSING', '<a href="#legacy">Go</a><a name="legacy"></a>', 0],
    ['LINK_PLACEHOLDER', '<a href="   ">Blank</a><a href="/contact">Contact</a><a>No href</a>', 1],
    ['LINK_PLACEHOLDER', '<a href="#">Top</a><a href="">Reload</a><a href="javascript:void(0)">Action</a>', 1],
    ['LINK_NAME_MISSING', '<a href="/other"><span></span></a>', 1],
    ['LINK_NAME_MISSING', '<a href="/other" aria-label="Home"></a><a href="/other"><img alt="Home"></a>', 0],
    ['BUTTON_NAME_MISSING', '<button></button><div role="button" tabindex="0"></div>', 2],
    ['BUTTON_NAME_MISSING', '<button aria-labelledby="name"></button><span id="name" hidden>Open</span><input type="submit" value="Send">', 0],
    ['REFERENCE_MISSING', '<button aria-controls="absent" aria-describedby="also-absent">Open</button>', 1],
    ['REFERENCE_MISSING', '<input aria-labelledby="name"><span id="name">Name</span>', 0],
    ['LABEL_INVALID', '<label for="absent">Name</label><label>Unbound</label>', 2],
    ['LABEL_INVALID', '<label for="name">Name</label><input id="name"><label>Other<input></label>', 0],
    ['HEADING_EMPTY', '<h2></h2><h2 aria-label="Named"></h2>', 1],
    ['HEADING_LEVEL_SKIP', '<h3>Skipped</h3><h2>Back</h2><h3>Valid</h3>', 1],
    ['FIELD_NAME_MISSING', '<input><select><option>Choose</option></select><textarea></textarea>', 3],
    ['FIELD_NAME_MISSING', '<label>Name<input></label><input aria-label="Other"><input type="hidden"><button></button>', 0],
    ['FIELD_PLACEHOLDER_ONLY', '<input placeholder="Name"><input placeholder="Name" aria-label="Name">', 1],
    ['FIELD_ERROR_UNASSOCIATED', '<input aria-label="Name" aria-invalid="true">', 1],
    ['FIELD_ERROR_UNASSOCIATED', '<input aria-label="Name" aria-invalid="true" aria-errormessage="error"><p id="error">Required</p>', 0],
    ['CONTENT_PLACEHOLDER', '<p>Lorem ipsum dolor sit amet</p><code>TODO example</code><input value="TODO">', 1],
    ['LINK_DEVELOPMENT', '<a href="http://localhost:3000">Local</a><a href="https://staging.example.org">Stage</a><a href="/relative">Relative</a>', 2],
    ['LINK_DEVELOPMENT', '<a href="https://example.org">Production</a><a href="https://production.dev">Production dev TLD</a><a href="#target">Anchor</a>', 0],
  ])('%s sur %s : %s résultat(s)', async (id, html, count) => {
    document.body.insertAdjacentHTML('beforeend', html);
    expect((await scan(id)).results).toHaveLength(count);
  });

  it('ignore les anciens contrôles retirés lors d’une analyse complète', async () => {
    document.body.insertAdjacentHTML('beforeend', '<p id="repeat">One</p><p id="repeat">Two</p><img src="image.png" alt="Image">');
    const image = document.querySelector('img')!;
    vi.spyOn(image, 'complete', 'get').mockReturnValue(false);
    const result = await runChecks(document, { sessionId: 1, version: 1 });
    expect(result.results.map(item => item.checkId)).not.toContain('ID_DUPLICATE');
    expect(result.results.map(item => item.checkId)).not.toContain('IMG_SPACE_REVIEW');
  });

  it('revalide un lien vide lorsqu’il devient un lien dièse ou JavaScript', async () => {
    document.body.insertAdjacentHTML('beforeend', '<a href="">Action</a>');
    const result = (await scan('LINK_PLACEHOLDER')).results[0]!;
    expect(isTargetValid(result.target)).toBe(true);
    document.querySelector('a')!.setAttribute('href', '#');
    expect(isTargetValid(result.target)).toBe(false);
    expect((await scan('LINK_PLACEHOLDER')).results).toHaveLength(0);
    document.querySelector('a')!.setAttribute('href', 'javascript:void(0)');
    expect((await scan('LINK_PLACEHOLDER')).results).toHaveLength(0);
  });

  it('exécute tous les contrôles par défaut, sans option de périmètre', async () => {
    document.body.insertAdjacentHTML('beforeend', '<button></button>');
    const all = await runChecks(document, { sessionId: 1, version: 1 });
    expect(all.results.some(result => result.checkId === 'BUTTON_NAME_MISSING')).toBe(true);
  });

  it('évite la collecte et les lectures de styles pour un contrôle de métadonnées seul', async () => {
    document.body.insertAdjacentHTML('beforeend', '<p>25%</p><button></button><input><img>');
    const styles = vi.spyOn(window, 'getComputedStyle');
    expect((await scan('PAGE_TITLE_MISSING')).results).toHaveLength(0);
    expect(styles).not.toHaveBeenCalled();
  });

  it('revalide la visibilité après la libération des caches du scan', async () => {
    document.body.insertAdjacentHTML('beforeend', '<section><button></button></section>');
    const result = (await scan('BUTTON_NAME_MISSING')).results[0]!;
    expect(isTargetValid(result.target)).toBe(true);
    document.querySelector('section')!.hidden = true;
    expect(isTargetValid(result.target)).toBe(false);
    document.querySelector('section')!.hidden = false;
    expect(isTargetValid(result.target)).toBe(true);
  });

  it('revalide les ancres et invalide un diagnostic si le lien a changé', async () => {
    document.body.insertAdjacentHTML('beforeend', '<a href="#missing">Go</a>');
    const result = (await scan('LINK_ANCHOR_MISSING')).results[0]!;
    expect(isTargetValid(result.target)).toBe(true);
    document.querySelector('a')!.setAttribute('href', '#another');
    expect(isTargetValid(result.target)).toBe(false);
    const current = (await scan('LINK_ANCHOR_MISSING')).results[0]!;
    const target = document.createElement('div'); target.id = 'another'; document.body.append(target);
    expect(isTargetValid(current.target)).toBe(false);
  });

  it('ne considère pas plusieurs h1 comme une erreur', async () => {
    document.body.insertAdjacentHTML('beforeend', '<h2>Section</h2><h1>Other main</h1><h2 hidden>Hidden</h2>');
    const result = await scan('HEADING_H1_MISSING');
    expect(result.results).toHaveLength(0);
    document.body.innerHTML = '<h2>Only secondary</h2>';
    expect((await scan('HEADING_H1_MISSING')).results[0]!.level).toBe('review');
  });

  it('distingue les métadonnées manquantes, invalides et les directives de préproduction', async () => {
    document.title = '';
    expect((await scan('PAGE_TITLE_MISSING')).results).toHaveLength(1);
    document.documentElement.removeAttribute('lang');
    expect((await scan('PAGE_LANG_MISSING')).results).toHaveLength(1);
    expect((await scan('PAGE_LANG_INVALID')).results).toHaveLength(0);
    document.documentElement.lang = 'fr_CA';
    expect((await scan('PAGE_LANG_INVALID')).results).toHaveLength(1);
    document.documentElement.lang = 'fr-CA';
    expect((await scan('PAGE_LANG_INVALID')).results).toHaveLength(0);
    document.head.insertAdjacentHTML('beforeend', '<meta name="ROBOTS" content="follow, NOINDEX">');
    expect((await scan('PAGE_NOINDEX')).results[0]!.level).toBe('review');
  });

  it('ne déclare pas cassée une image encore en chargement', async () => {
    document.body.insertAdjacentHTML('beforeend', '<img src="image.png" alt="Image">');
    const image = document.querySelector('img')!;
    vi.spyOn(image, 'complete', 'get').mockReturnValue(false);
    expect((await scan('IMG_BROKEN')).results).toHaveLength(0);
    vi.spyOn(image, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(image, 'naturalWidth', 'get').mockReturnValue(0);
    expect((await scan('IMG_BROKEN')).results).toHaveLength(1);
    vi.spyOn(image, 'naturalWidth', 'get').mockReturnValue(200);
    expect((await scan('IMG_BROKEN')).results).toHaveLength(0);
  });

  it('signale une image surdimensionnée comme un point à vérifier', async () => {
    document.body.insertAdjacentHTML('beforeend', '<img src="large.png" alt="Large">');
    const image = document.querySelector('img')!;
    vi.spyOn(image, 'complete', 'get').mockReturnValue(true);
    vi.spyOn(image, 'naturalWidth', 'get').mockReturnValue(2400);
    vi.spyOn(image, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100));
    expect((await scan('IMG_OVERSIZED')).results[0]!.level).toBe('review');
  });

  it('repère la cause du débordement et ignore le contenu rogné dans un carrousel', async () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="wide"><p>Overflow</p></div><div id="clip" style="overflow-x:hidden"><p id="slide">Slide</p></div>');
    vi.spyOn(document.getElementById('wide')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 2000, 50));
    vi.spyOn(document.querySelector('#wide p')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 2000, 30));
    vi.spyOn(document.getElementById('clip')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 80, 300, 50));
    vi.spyOn(document.getElementById('slide')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(2000, 80, 200, 30));
    const result = await scan('RESPONSIVE_OVERFLOW');
    expect(result.results).toHaveLength(1);
    expect(result.results[0]!.target.kind).toBe('inspection');
    if (result.results[0]!.target.kind === 'inspection') expect(result.results[0]!.target.element.id).toBe('wide');
  });

  it('respecte l’arrêt sans publier de résultats tardifs', async () => {
    document.body.insertAdjacentHTML('beforeend', '<button></button>');
    const result = await runChecks(document, { sessionId: 1, version: 1, cancelled: () => true });
    expect(result.results).toHaveLength(0);
  });

  it('exclut les valeurs des champs des extraits', async () => {
    document.body.innerHTML = '<h1>Value <input value="SECRET_EMBEDDED"></h1><h2 aria-labelledby="editable-name"></h2><span id="editable-name" role="textbox" contenteditable="true">SECRET_EDITABLE</span>';
    const result = await runChecks(document, { sessionId: 1, version: 1 });
    expect(result.results.map(item => item.excerpt).join(' ')).not.toContain('SECRET_');
  });
});
