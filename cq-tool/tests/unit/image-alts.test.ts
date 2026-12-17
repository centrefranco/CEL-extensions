import { afterEach, describe, expect, it, vi } from 'vitest';
import { describeAlt, ShowImageAlts } from '../../src/tools/show-image-alts';
import { AuditSession } from '../../src/app/session';

let tool: ShowImageAlts | null = null;
let session: AuditSession | null = null;
afterEach(() => {
  tool?.clear(); tool = null;
  session?.destroy(); session = null;
  document.body.replaceChildren();
});

const labels = () => [...document.querySelector('[data-audit-alt-overlay]')!.shadowRoot!.querySelectorAll<HTMLElement>('[data-audit-alt-state]')];
const images = () => document.querySelectorAll('img');
function setup() {
  vi.spyOn(HTMLImageElement.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(20, 30, 200, 100));
  tool = new ShowImageAlts(document);
  tool.setEnabled(true);
  return tool;
}

describe('textes alternatifs sur les images', () => {
  it.each([
    [null, 'missing'], ['', 'empty'], [' \t\n\u00a0', 'empty'], ['Portrait', 'short'],
    ['Un beau paysage', 'short'], ['Un\u00a0beau\n paysage', 'short'], ['L’oiseau bleu-gris vole', 'short'],
    ['Une rivière dans les montagnes', 'text'],
  ] as const)('classe %j en %s', (alt, state) => {
    const image = document.createElement('img');
    if (alt !== null) image.setAttribute('alt', alt);
    expect(describeAlt(image).state).toBe(state);
  });

  it('affiche les quatre états sans interpréter le alt comme du HTML ni modifier les images', async () => {
    document.body.innerHTML = '<a href="#test"><img></a><img alt=""><img alt="Un beau paysage"><img alt="Une rivière dans les montagnes">';
    const original = document.body.innerHTML;
    setup();
    await vi.waitFor(() => expect(labels()).toHaveLength(4));
    expect(labels().map(label => label.dataset.auditAltState)).toEqual(['missing', 'empty', 'short', 'text']);
    expect(labels()[2]!.textContent).toContain('3 mots — Un beau paysage');
    images()[3]!.alt = '<script>alert("test")</script>';
    await vi.waitFor(() => expect(labels()[3]!.textContent).toContain('<script>'));
    expect(labels()[3]!.querySelector('script')).toBeNull();
    images()[3]!.alt = 'Une rivière dans les montagnes';
    expect(document.body.innerHTML).toBe(original);
    expect(document.querySelector<HTMLElement>('[data-audit-alt-overlay]')!.style.pointerEvents).toBe('none');
  });

  it('suit les changements de alt, visibilité, ajouts et retraits même sans analyse', async () => {
    document.body.innerHTML = '<div><img alt="Un paysage"></div>';
    setup();
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    images()[0]!.removeAttribute('alt');
    await vi.waitFor(() => expect(labels()[0]!.dataset.auditAltState).toBe('missing'));
    images()[0]!.alt = '  ';
    await vi.waitFor(() => expect(labels()[0]!.textContent).toContain('espaces uniquement'));
    const parent = document.body.firstElementChild as HTMLElement;
    parent.hidden = true;
    await vi.waitFor(() => expect(labels()).toHaveLength(0));
    parent.hidden = false;
    document.body.append(document.createElement('img'));
    await vi.waitFor(() => expect(labels()).toHaveLength(2));
    parent.remove();
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
  });

  it('retire les étiquettes et annule les traitements en attente à la désactivation', async () => {
    document.body.innerHTML = '<img>';
    const instance = setup();
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    images()[0]!.alt = 'Nouveau texte';
    instance.setEnabled(false);
    await new Promise(resolve => setTimeout(resolve, 40));
    expect(document.querySelector('[data-audit-alt-overlay]')).toBeNull();
    instance.setEnabled(true);
    await vi.waitFor(() => expect(labels()[0]!.textContent).toContain('Nouveau texte'));
    expect(document.querySelectorAll('[data-audit-alt-overlay]')).toHaveLength(1);
  });

  it('reste indépendant des filtres et du rescan et disparaît à l’arrêt de la session', async () => {
    document.body.innerHTML = '<img alt="Un paysage">';
    vi.spyOn(HTMLImageElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 30, 200, 100));
    const notify = vi.fn();
    session = new AuditSession(document, undefined, { autoScan: false, onImageAltsChanged: notify });
    session.setImageAlts(true);
    session.setFilters({ typography: false, images: false });
    await vi.waitFor(() => expect(labels()).toHaveLength(1));
    expect(session.getSnapshot().status).toBe('idle');
    expect(session.getSnapshot().results).toHaveLength(0);
    session.stop();
    expect(notify).toHaveBeenLastCalledWith(false);
    expect(document.querySelector('[data-audit-alt-overlay]')).toBeNull();
  });
});
