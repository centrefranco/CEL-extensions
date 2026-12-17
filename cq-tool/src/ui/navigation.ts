const views = { results: 'Résultats', filters: 'Filtres', tools: 'Repères' } as const;
type View = keyof typeof views;

/** Chaque vue conserve ses contrôles et sa position de défilement. */
export function createNavigation(panels: Record<View, HTMLElement>) {
  const bar = document.createElement('div');
  bar.className = 'tabs';
  bar.setAttribute('role', 'tablist');
  bar.setAttribute('aria-label', 'Vues de l’inspecteur');
  const keys = Object.keys(views) as View[];
  const tabs = new Map<View, HTMLButtonElement>();
  const show = (view: View, focus = false) => {
    for (const [key, tab] of tabs) {
      tab.setAttribute('aria-selected', String(key === view));
      tab.tabIndex = key === view ? 0 : -1;
      panels[key].hidden = key !== view;
    }
    if (focus) tabs.get(view)?.focus();
  };
  for (const [index, key] of keys.entries()) {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.id = `audit-tab-${key}`;
    tab.textContent = views[key];
    tab.setAttribute('role', 'tab');
    const panel = panels[key];
    panel.id = `audit-view-${key}`;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', tab.id);
    panel.tabIndex = 0;
    tab.setAttribute('aria-controls', panel.id);
    tab.addEventListener('click', () => show(key));
    tab.addEventListener('keydown', event => {
      const next = { Home: 0, End: keys.length - 1, ArrowLeft: (index + keys.length - 1) % keys.length,
        ArrowRight: (index + 1) % keys.length }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      show(keys[next]!, true);
    });
    tabs.set(key, tab);
    bar.append(tab);
  }
  show('results');
  return { bar, show };
}
