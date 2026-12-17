import { afterEach, describe, expect, it, vi } from 'vitest';
import { tabOrder } from '../../src/page/focus';
import { AuditSession } from '../../src/app/session';
import { ShowTabOrder } from '../../src/tools/show-tab-order';

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });
const order = () => tabOrder(document).map(element => element.id);
describe('ordre de tabulation', () => {
  it('classe les tabindex positifs puis les éléments natifs dans l’ordre du document', () => {
    document.body.innerHTML = '<a id="link" href="/">Link</a><button id="two" tabindex="2">Two</button><button id="one" tabindex="1">One</button><button id="also-two" tabindex="2">Same</button><button id="negative" tabindex="-1">Skip</button><input id="field">';
    expect(order()).toEqual(['one', 'two', 'also-two', 'link', 'field']);
  });
  it('respecte disabled, inert, les détails fermés et inclut aria-hidden réellement tabulable', () => {
    document.body.innerHTML = '<fieldset disabled><legend><button id="legend">Legend</button></legend><button id="disabled">Disabled</button></fieldset><div inert><button>Inert</button></div><details><summary id="summary">Open</summary><button>Closed</button></details><div aria-hidden="true"><button id="hidden-name">Tab</button></div>';
    expect(order()).toEqual(['legend', 'summary', 'hidden-name']);
  });
  it('ne retient qu’un arrêt par groupe radio, par formulaire et selon la sélection', () => {
    document.body.innerHTML = '<form><input type="radio" name="choice" id="a"><input type="radio" name="choice" id="b" checked></form><form><input type="radio" name="choice" id="c"><input type="radio" name="choice" id="d"></form>';
    expect(order()).toEqual(['b', 'c']);
  });
  it('inclut le contenu éditable externe et le cadre, sans entrer dans le panneau', () => {
    document.body.innerHTML = '<div id="editor" contenteditable="true"><span contenteditable="true">Nested</span></div><iframe id="frame" title="Frame"></iframe><div data-web-audit-root><button>Extension</button></div>';
    expect(order()).toEqual(['editor', 'frame']);
  });
  it('dessine les numéros sans déplacer le focus et nettoie l’outil', async () => {
    document.body.innerHTML = '<button id="first">One</button><a id="second" href="/">Two</a>';
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 50, 100, 30));
    const tool = new ShowTabOrder(document);
    const before = document.activeElement;
    try {
      tool.setEnabled(true);
      const labels = () => document.querySelector('[data-audit-tab-overlay]')!.shadowRoot!.querySelectorAll('[data-audit-tab-order]');
      await vi.waitFor(() => expect(labels()).toHaveLength(2));
      expect(document.activeElement).toBe(before);
      expect([...labels()].map(label => label.textContent)).toEqual(['1', '2']);
      document.getElementById('second')!.setAttribute('hidden', '');
      await vi.waitFor(() => expect(labels()).toHaveLength(1));
    } finally { tool.clear(); }
    expect(document.querySelector('[data-audit-tab-overlay]')).toBeNull();
  });
  it('fonctionne sans analyse et reste indépendant des autres outils, puis s’arrête', async () => {
    document.body.innerHTML = '<h1>Title</h1><button>Open</button>';
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(50, 50, 100, 30));
    const notify = vi.fn(); const session = new AuditSession(document, undefined, { autoScan: false, onTabOrderChanged: notify });
    try {
      session.setHeadingLevels(true); session.setTabOrder(true);
      await vi.waitFor(() => expect(document.querySelector('[data-audit-tab-overlay]')!.shadowRoot!.querySelectorAll('[data-audit-tab-order]')).toHaveLength(1));
      expect(session.getSnapshot().results).toHaveLength(0);
      session.setHeadingLevels(false);
      expect(session.getSnapshot().showTabOrder).toBe(true);
      session.stop(); expect(notify).toHaveBeenLastCalledWith(false);
      expect(document.querySelector('[data-audit-tab-overlay]')).toBeNull();
    } finally { session.destroy(); }
  });
});
