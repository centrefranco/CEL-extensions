import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShowHeadingLevels } from '../../src/tools/show-heading-levels';
import { AuditSession } from '../../src/app/session';

let tool: ShowHeadingLevels | null = null;
let session: AuditSession | null = null;
afterEach(() => {
  tool?.clear(); tool = null;
  session?.destroy(); session = null;
  document.body.replaceChildren();
});
const labels = () => [...document.querySelector('[data-audit-heading-overlay]')!.shadowRoot!.querySelectorAll<HTMLElement>('[data-audit-heading-level]')];
function setup() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 30, 200, 40));
  tool = new ShowHeadingLevels(document); tool.setEnabled(true);
  return tool;
}

describe('niveaux des titres sur la page', () => {
  it('affiche les six niveaux HTML sans changer le contenu, les liens ou les noms accessibles', async () => {
    document.body.innerHTML = '<h1><a href="#suite">Accueil</a></h1><h2>Section</h2><h3></h3><h4>Quatre</h4><h5>Cinq</h5><h6>Six</h6><div role="heading" aria-level="2">ARIA</div>';
    const original = document.body.innerHTML;
    setup();
    await vi.waitFor(() => expect(labels()).toHaveLength(6));
    expect(labels().map(label => label.textContent)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    expect(document.body.innerHTML).toBe(original);
    const host = document.querySelector<HTMLElement>('[data-audit-heading-overlay]')!;
    expect(host.style.pointerEvents).toBe('none');
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });

  it('suit les changements de balise, la visibilité et les retraits sans analyse', async () => {
    document.body.innerHTML = '<section><h2>Section</h2></section><h3 hidden>Caché</h3>';
    setup();
    await vi.waitFor(() => expect(labels().map(label => label.textContent)).toEqual(['H2']));
    document.querySelector('h2')!.outerHTML = '<h4>Nouvelle section</h4>';
    await vi.waitFor(() => expect(labels()[0]!.textContent).toBe('H4'));
    document.querySelector('h3')!.hidden = false;
    await vi.waitFor(() => expect(labels()).toHaveLength(2));
    document.querySelector('section')!.remove();
    await vi.waitFor(() => expect(labels().map(label => label.textContent)).toEqual(['H3']));
    tool!.clear();
    expect(document.querySelector('[data-audit-heading-overlay]')).toBeNull();
  });

  it('rogne les repères au conteneur défilant et ignore les titres hors écran', async () => {
    document.body.innerHTML = '<div style="overflow-x:hidden;overflow-y:hidden"><h2>Partiel</h2></div><h3>Hors écran</h3>';
    setup();
    document.querySelector('div')!.getBoundingClientRect = () => new DOMRect(60, 50, 100, 20);
    document.querySelector('h3')!.getBoundingClientRect = () => new DOMRect(40, -100, 200, 40);
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    expect(labels()[0]!.style.left).toBe('60px');
    expect(labels()[0]!.style.top).toBe('50px');
    expect(labels()[0]!.style.width).toBe('100px');
    expect(labels()[0]!.style.height).toBe('20px');
  });

  it('reste indépendant du scan manuel et des filtres, se nettoie à l’arrêt et se réactive', async () => {
    document.body.innerHTML = '<h1>Accueil</h1>';
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(40, 30, 200, 40));
    const changed = vi.fn();
    session = new AuditSession(document, undefined, { autoScan: false, onHeadingLevelsChanged: changed });
    session.setHeadingLevels(true);
    session.setFilters({ typography: false, images: false, headings: false });
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    expect(session.getSnapshot().results).toHaveLength(0);
    expect(session.getSnapshot().status).toBe('idle');
    session.stop();
    expect(changed).toHaveBeenLastCalledWith(false);
    expect(document.querySelector('[data-audit-heading-overlay]')).toBeNull();
    session.setHeadingLevels(true);
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    expect(session.getSnapshot().status).toBe('idle');
    session.destroy(); session = null;
    expect(document.querySelector('[data-audit-heading-overlay]')).toBeNull();
  });
});
