import { catalogChoices, formats } from "./catalogue.mjs";
import css from "./styles.css";
import palette from "./palette.css";
import { themes, setEditorTheme } from "./themes.mjs";
import { icon } from "./icons.mjs";

const FAVORITES = "cel:components:favorites:v1";
const THEME = "cel:components:theme:v1";
const themeChanges = new EventTarget();
const memory = new Map();

function read(key, fallback) {
  if (memory.has(key)) return memory.get(key);
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    memory.delete(key);
  } catch { memory.set(key, value); }
}

function favoriteKeys() {
  const ids = read(FAVORITES, []);
  return new Set(Array.isArray(ids) ? ids.filter(key => typeof key === "string") : []);
}
const favoriteId = item => JSON.stringify([item.type, item.name, item.id]);
const normalize = text => text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
const categories = [
  ["Mise en page", ["grid", "tableau", "boite-sans-creator", "nbsp"]],
  ["Images et médias", ["mediaimage", "fullimg", "jwplayer", "medialink"]],
  ["Documents et activités", ["artefact", "h5p", "storyline", "ifram", "forum", "modalbox"]],
  ["Autres composants", []],
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function button(label, symbol, run, className, compact = false) {
  const node = el("button", className);
  node.type = "button";
  if (symbol) node.append(icon(symbol));
  if (compact) {
    node.setAttribute("aria-label", label);
    node.title = label;
  } else node.append(el("span", "", label));
  node.onclick = run;
  return node;
}

function searchBox(placeholder, list, emptyLabel) {
  const field = el("input");
  field.type = "search";
  field.placeholder = placeholder + "…";
  field.setAttribute("aria-label", placeholder);
  const empty = el("p", "empty", emptyLabel);
  empty.setAttribute("role", "status");
  const wrap = el("label", "search");
  wrap.append(icon("search"), field);
  field.oninput = () => {
    const query = normalize(field.value.trim());
    let matches = 0;
    for (const row of list.querySelectorAll("[data-keywords]")) {
      row.hidden = !row.dataset.keywords.includes(query);
      if (!row.hidden) matches++;
    }
    for (const group of list.querySelectorAll("section"))
      group.hidden = !group.querySelector("[data-keywords]:not([hidden])");
    empty.hidden = !!matches;
  };
  list.append(empty);
  field.oninput();
  function navigate(event) {
    const choices = [...list.querySelectorAll("[data-keywords]:not([hidden]) [data-choice]")];
    if (event.key === "Enter" && event.target === field && choices.length === 1) {
      event.preventDefault();
      choices[0].click();
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const current = event.target.closest("[data-keywords]")?.querySelector("[data-choice]");
    const index = choices.indexOf(current);
    const next = event.key === "ArrowDown" ? index + 1 : index - 1;
    (choices[next] || field).focus();
  }
  list.onkeydown = field.onkeydown = navigate;
  return wrap;
}

// Le document TinyMCE ne reçoit aucun contrôle ni marqueur de l’outil.
export function createUI(editor, api) {
  const host = el("div");
  host.dataset.celComponentsToolbar = "";
  host.dataset.celEditorId = editor.id;
  host.lang = "fr";
  const root = host.attachShadow({mode: "open"});
  const listeners = new AbortController();
  const {signal} = listeners;
  const bar = el("div", "bar");
  bar.setAttribute("role", "group");
  bar.setAttribute("aria-label", "Composants CEL");
  const add = button("Ajouter", "plus", () => openCatalog(), "add primary");
  add.title = "Insérer un composant au curseur";
  add.setAttribute("aria-label", "Ajouter");
  const favorites = el("div", "favorites");
  const edit = button("Options", "options", () => openEdit(), "edit");
  edit.title = "Options et actions du composant";
  const files = button("Contenus partagés", "folder", () => openFiles(), "files");
  const more = button("Tous les favoris", "more", () => openCatalog(true), "more", true);
  more.hidden = true;
  edit.setAttribute("aria-label", "Options");
  files.setAttribute("aria-label", "Contenus partagés");
  files.title = "Contenus partagés";
  const theme = button("Thème", "theme", openThemes, "theme");
  theme.setAttribute("aria-label", "Thème d’édition");
  theme.setAttribute("aria-haspopup", "dialog");
  theme.hidden = !editor.iframeElement;
  const status = el("div", "status");
  status.setAttribute("role", "status");
  const toast = el("div", "toast");
  toast.setAttribute("role", "status");
  bar.append(add, edit, favorites, more, files, theme);
  const tray = el("div", "tray");
  tray.append(bar, status);
  const context = el("div", "context");
  const outline = el("div", "outline");
  const panel = el("dialog");
  panel.setAttribute("aria-labelledby", "heading");
  const content = el("div", "content");
  const header = el("header");
  const heading = el("h2");
  heading.id = "heading";
  header.append(heading, button("Fermer", "close", () => panel.close(), "close", true));
  const error = el("p", "error");
  error.setAttribute("role", "alert");
  panel.append(header, content, error);
  root.append(el("style", "", palette + css), tray, outline, context, panel, toast);
  editor.getContainer().before(host);
  for (const node of [bar, context]) {
    node.onmousedown = event => {
      if (event.button === 0 && event.target.closest("button")) event.preventDefault();
    };
  }
  let catalog, loadError, current, timer, frame, generation = 0, opener;
  let choices = [], shortcuts = [];
  let ids = favoriteKeys();
  let activeTheme, clearTheme;

  function syncTheme() {
    if (theme.hidden) return;
    const id = read(THEME);
    const selected = themes.find(item => item.id === id) || themes[0];
    if (activeTheme === selected) return;
    clearTheme?.();
    clearTheme = setEditorTheme(editor.getDoc(), selected);
    activeTheme = selected;
    host.toggleAttribute("data-vision", !!selected.vision);
    theme.title = "Thème d’édition · " + selected.label;
    for (const option of content.querySelectorAll("[data-theme]"))
      option.setAttribute("aria-pressed", String(option.dataset.theme === selected.id));
    schedule();
  }

  function openThemes() {
    const list = el("div", "themes");
    let group;
    for (const item of themes) {
      const section = item.vision ? "Confort visuel" : "Styles d’édition";
      if (item.css && group !== section) {
        list.append(el("h3", "", section));
        group = section;
      }
      const option = button(item.label, null, () => {
        save(THEME, item.id);
        themeChanges.dispatchEvent(new Event("change"));
        panel.close();
      }, "theme-option");
      option.dataset.theme = item.id;
      option.setAttribute("aria-pressed", String(item === activeTheme));
      option.firstChild.append(el("small", "", item.description));
      const sample = el("span", "sample", "Aa");
      sample.setAttribute("aria-hidden", "true");
      option.prepend(sample);
      option.append(icon("check"));
      list.append(option);
    }
    show("Thème d’édition", el("p", "note", "Ce choix s’applique à vos cours dans ce navigateur et ne change rien pour les élèves."), list);
    list.querySelector('[aria-pressed="true"]').focus();
    opener = theme;
  }

  function notice(text, failed = false) {
    clearTimeout(timer);
    toast.classList.toggle("failed", failed);
    toast.textContent = text;
    timer = setTimeout(() => { toast.textContent = ""; }, failed ? 7000 : 3000);
  }

  function safe(fn) {
    try { return fn(); }
    catch (e) {
      if (panel.open) error.textContent = e.message;
      else notice(e.message, true);
    }
  }

  function show(title, ...nodes) {
    generation++;
    toast.textContent = "";
    heading.textContent = title;
    error.textContent = "";
    content.replaceChildren(...nodes);
    content.scrollTop = 0;
    if (!panel.open) {
      opener = root.activeElement || add;
      panel.showModal();
    }
    positionPanel();
    (content.querySelector("input,select,button:not(:disabled),a[href]") || header.lastChild).focus({preventScroll:true});
    schedule();
  }

  function positionPanel() {
    const rect = bar.getBoundingClientRect();
    const available = window.innerHeight - panel.offsetHeight;
    const top = available / 2;
    panel.style.top = Math.max(0, top) + "px";
    const center = rect.left + (rect.width - panel.offsetWidth) / 2;
    panel.style.left = Math.max(8, Math.min(center, window.innerWidth - panel.offsetWidth - 8)) + "px";
  }

  panel.onclick = event => {
    if (event.target !== panel) return;
    const r = panel.getBoundingClientRect();
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)
      panel.close();
  };
  panel.onclose = () => {
    if (panel.open || signal.aborted) return;
    generation++;
    content.replaceChildren();
    if (opener) (opener.isConnected ? opener : add).focus({preventScroll:true});
    opener = null;
    schedule();
  };

  function commit(fn, message) {
    safe(() => {
      // TinyMCE ne peut pas reprendre le focus tant que la boîte est modale.
      opener = null;
      if (panel.open) panel.close();
      fn();
      editor.focus();
      notice(message + " Ctrl+Z pour annuler.");
      refresh();
    });
  }

  function fitFavorites() {
    if (!favorites.childElementCount) { more.hidden = true; return; }
    // Mesurer avec la largeur réelle de D2L et réserver le bouton de débordement.
    const unit = parseFloat(getComputedStyle(favorites.firstElementChild).width);
    if (!unit) return;
    const available = favorites.clientWidth + (more.hidden ? 0 : more.offsetWidth + parseFloat(getComputedStyle(bar).columnGap));
    more.hidden = unit * favorites.childElementCount <= available;
    const capacity = Math.floor(favorites.clientWidth / unit);
    for (const [i, child] of [...favorites.children].entries()) child.hidden = i >= capacity;
  }

  function renderFavorites() {
    favorites.replaceChildren();
    for (const item of shortcuts) {
      if (!ids.has(favoriteId(item))) continue;
      favorites.append(button(item.label, item, () => safe(() => insert(item, api.capture())), "favorite", true));
    }
    for (const star of content.querySelectorAll(".favorite-toggle")) {
      const selected = ids.has(star.dataset.id);
      star.setAttribute("aria-pressed", String(selected));
      star.title = (selected ? "Retirer des favoris · " : "Ajouter aux favoris · ") + star.dataset.label;
      star.setAttribute("aria-label", star.title);
    }
    fitFavorites();
    schedule();
  }

  function choiceRow(choice, session) {
    const row = el("div", "row");
    const variants = choice.variants || [choice];
    row.dataset.keywords = normalize([choice.label, ...variants.flatMap(v =>
      [v.label, v.name, v.id, v.format, v.entry.label, v.entry.catalogue?.variantTitle])].join(" "));
    const item = button(choice.label, choice, () => safe(() => {
      if (choice.variants) openVariants(choice, session);
      else insert(choice, session);
    }), "choice");
    item.dataset.entry = choice.id;
    item.dataset.choice = "";
    row.append(item);
    if (choice.variants) {
      item.append(icon("next"));
      item.setAttribute("aria-haspopup", "dialog");
    } else {
      if (choice.entry.description) item.title = choice.entry.description;
      const id = favoriteId(choice);
      const star = button(choice.label, "star", () => {
        ids = favoriteKeys();
        if (ids.has(id)) ids.delete(id); else ids.add(id);
        save(FAVORITES, [...ids]);
        renderFavorites();
      }, "favorite-toggle", true);
      star.dataset.id = id;
      star.dataset.label = choice.label;
      row.append(star);
    }
    return row;
  }

  function openCatalog(onlyFavorites = false, existing = null) {
    safe(() => {
      const session = existing || api.capture();
      const list = el("div", "list choices");
      const groups = categories.map(([name], index) => {
        const section = el("section", "group-" + index);
        section.append(el("h3", "", name));
        list.append(section);
        return section;
      });
      const items = onlyFavorites ? shortcuts.filter(item => ids.has(favoriteId(item))) : choices;
      for (const item of items) {
        const index = categories.findIndex(([, names]) => item.type === "med" && names.includes(item.name));
        groups.at(index).append(choiceRow(item, session));
      }
      show(onlyFavorites ? "Favoris" : "Ajouter un composant",
        searchBox("Rechercher un composant", list, items.length ? "Aucun résultat." : "Catalogue vide."), list);
      renderFavorites();
    });
  }

  function openVariants(group, session) {
    const list = el("div", "variants");
    for (const variant of group.variants) list.append(choiceRow(variant, session));
    show(group.label, list, button("Retour au catalogue", null, () => openCatalog(false, session), "back"));
    renderFavorites();
  }

  function insert(item, session) {
    const { entry, format } = item;
    const options = api.form(entry);
    const preset = {};
    if (item.type === "med" && (format || entry.id === "med-artefact-pdf" || /^med-grid-(left|right|equal|triple)$/.test(entry.id))) {
      options.fields = options.fields.filter(f => f.attribute !== "data-prop-type");
      if (format && format !== options.props["data-prop-type"]) preset["data-prop-type"] = format;
    }
    const apply = changes => commit(() => api.insert(session, entry, {...preset, ...changes}), "Composant inséré.");
    if (!options.fields.length) return apply({});
    show(item.label, fields(options, "Insérer", apply));
  }

  function layoutField(field, current) {
    const set = el("fieldset", "layouts");
    set.append(el("legend", "", field.label));
    const values = field.options.map(option => Array.isArray(option) ? option : [option, option]);
    if (field.allowDefault !== false) values.push(["", "Par défaut"]);
    if (!values.some(([value]) => value === current)) values.push([current, current || "Par défaut"]);
    for (const [value, label] of values) {
      const tile = el("label");
      const radio = el("input");
      radio.type = "radio";
      radio.name = "layout";
      radio.dataset.prop = field.attribute;
      radio.value = value;
      radio.checked = value === current;
      tile.append(radio, icon(value ? "med-grid-" + value : "options"), el("span", "", label));
      set.append(tile);
    }
    return set;
  }

  function fields({fields, props, editNote}, submit, apply, node) {
    const form = el("form");
    const controls = [];
    for (const field of fields) {
      const label = el("label", "field", field.label);
      const control = el(field.type === "select" ? "select" : "input");
      control.dataset.prop = field.attribute;
      const current = props[field.attribute] ?? "";
      if (node?.dataset.componentType === "med" && node.dataset.component === "grid" &&
          field.attribute === "data-prop-type" && field.type === "select") {
        const layout = layoutField(field, current);
        controls.push([field.attribute, current, () => layout.querySelector(":checked").value]);
        form.append(layout);
        continue;
      }
      if (field.type === "select") {
        if (field.allowDefault !== false) control.append(new Option("Valeur par défaut du composant", ""));
        for (const option of field.options) {
          const [value, text] = Array.isArray(option) ? option : [option, option];
          const office = node?.dataset.component === "artefact" && field.attribute === "data-prop-type";
          control.append(new Option(office && Object.hasOwn(formats, value) ? formats[value] : text, value));
        }
        if (![...control.options].some(o => o.value === current))
          control.append(new Option((current || "Par défaut") + " (valeur actuelle)", current));
      } else control.maxLength = 500;
      control.value = current;
      controls.push([field.attribute, current, () => control.value]);
      label.append(control);
      form.append(label);
    }
    if (!controls.length) form.append(el("p", "note", "Ce composant ne propose aucun réglage."));
    if (editNote) form.append(el("p", "note", editNote));
    const actions = el("footer");
    actions.append(button("Annuler", null, () => panel.close()));
    if (controls.length) {
      const save = button(submit, null, null, "primary");
      save.type = "submit";
      actions.append(save);
    }
    form.append(actions);
    form.onsubmit = event => {
      event.preventDefault();
      const changes = {};
      for (const [name, initial, readValue] of controls) {
        const value = readValue();
        if (value !== initial) changes[name] = value || null;
      }
      apply(changes);
    };
    return form;
  }

  function labelFor(node) {
    const { component, componentType, propType, propMediaType } = node.dataset;
    if (componentType === "med") {
      if (component === "artefact" && Object.hasOwn(formats, propType)) return "Document " + formats[propType];
      const variant = component === "grid" ? "med-grid-" + propType :
        component === "artefact" ? (propType === "pdf" ? "med-artefact-pdf" : "med-artefact") :
        component === "mediaimage" ? "med-mediaimage-" + (propMediaType || "image") :
        component === "modalbtn" ? "med-modal" : null;
      const match = catalog?.entries.find(entry => entry.id === variant);
      if (match) return match.label;
    }
    return catalog?.components.find(c => c.name === node.dataset.component &&
      c.type === (node.dataset.componentType || "site"))?.label || node.dataset.component;
  }

  function actionRow(node, session) {
    const actions = el("div", "actions");
    const caps = api.capabilities(node);
    const items = [
      ["up", "Monter", "Composant déplacé."],
      ["down", "Descendre", "Composant déplacé."],
      ["remove", "Supprimer", "Composant supprimé."],
    ];
    for (const [action, label, message] of items) {
      const control = button(label, action, () => safe(() => {
        const captured = session || api.capture();
        const apply = () => commit(() => api.act(captured, node, action), message);
        if (action !== "remove") return apply();
        const footer = el("footer");
        footer.append(button("Annuler", null, () => panel.close()), button("Supprimer", "remove", apply, "danger"));
        const linked = node.matches("[data-prop-modalid]") ? " Le bouton et sa fenêtre seront retirés ensemble." : "";
        show("Supprimer « " + labelFor(node) + " » ?", el("p", "", "Tout le contenu du composant sera retiré." + linked), footer);
      }), action, !session);
      control.dataset.action = action;
      control.disabled = !caps[action];
      if (control.disabled && caps.reason) control.title = caps.reason;
      actions.append(control);
    }
    if (session && caps.reason) actions.append(el("p", "note", caps.reason));
    return actions;
  }

  function editableTargets() {
    return api.targets().filter(node => api.capabilities(node).remove || api.form(node).fields.length);
  }

  function openEdit(node = current) {
    safe(() => {
      if (!editableTargets().includes(node)) throw new Error("Sélectionnez un composant.");
      const session = api.capture();
      const options = api.form(node);
      show(labelFor(node), actionRow(node, session), fields(options, "Enregistrer", changes => {
        if (!Object.keys(changes).length) return panel.close();
        commit(() => api.update(session, node, changes), "Options appliquées.");
      }, node));
    });
  }

  function link(label, href) {
    const a = el("a", "", label);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = label + " (nouvel onglet)";
    a.append(icon("external"));
    a.onclick = a.onauxclick = event => {
      try { api.check(); }
      catch (e) { event.preventDefault(); error.textContent = e.message; }
    };
    return a;
  }

  async function openFiles(reload = false) {
    const title = "Contenus partagés";
    show(title, el("p", "note", "Chargement des fichiers…"));
    const request = generation;
    let result;
    try { result = await api.files(reload); }
    catch (e) { result = {groups: [], error: e.message}; }
    if (signal.aborted || !panel.open || generation !== request) return;
    const list = el("div", "list");
    for (const group of result.groups) {
      const section = el("section");
      section.append(el("h3", "", group.label));
      for (const file of group.files) {
        const row = el("div", "row");
        const title = el("span", "filename", file.label);
        if (file.label !== file.name) title.append(el("small", "", file.name));
        row.append(title);
        if (file.href) {
          const edit = link("Modifier", file.href);
          edit.dataset.file = file.name;
          edit.setAttribute("aria-label", "Modifier " + file.name + " dans D2L (nouvel onglet)");
          row.append(edit);
        }
        section.append(row);
      }
      list.append(section);
    }
    const footer = el("footer");
    footer.append(button("Actualiser", null, () => openFiles(true), "retry"));
    const note = "Chaque fichier s’ouvre dans un nouvel onglet et peut alimenter plusieurs pages.";
    const nodes = [el("p", "note", note)];
    if (result.groups.length) nodes.push(list);
    else if (!result.error) nodes.push(el("p", "empty", "Aucun fichier HTML dans shared-content."));
    show(title, ...nodes, footer);
    error.textContent = result.error || (result.missing?.length ?
      "Fichiers référencés absents de shared-content — " + result.missing.join(", ") : "");
  }

  function refresh() {
    if (signal.aborted) return;
    if (catalog !== api.catalog || loadError !== api.error) {
      catalog = api.catalog;
      choices = catalog ? catalogChoices(catalog) : [];
      shortcuts = choices.flatMap(choice => choice.variants || [choice]);
      loadError = api.error;
      renderFavorites();
      status.textContent = loadError || (catalog ? "" : "Chargement des composants…");
      if (loadError) status.append(button("Réessayer", null, () => api.reload(), "retry"));
      add.disabled = !catalog;
      current = null;
    }
    const [node, parent] = catalog ? editableTargets() : [];
    edit.disabled = !node;
    if (node !== current || (node && !panel.open && !context.contains(root.activeElement))) {
      current = node;
      context.replaceChildren();
      if (parent) context.append(button("Options du parent · " + labelFor(parent), "parent", () => openEdit(parent), "parent", true));
      if (node) context.append(button("Options · " + labelFor(node), "options", () => openEdit(node), "options", true), actionRow(node));
    }
    schedule();
  }

  function schedule() {
    if (!frame && !signal.aborted) frame = requestAnimationFrame(layout);
  }

  function layout() {
    frame = 0;
    outline.hidden = context.hidden = true;
    fitFavorites();
    if (panel.open) positionPanel();
    const iframe = editor.iframeElement || editor.getContentAreaContainer()?.querySelector("iframe");
    if (!host.isConnected || !iframe || !catalog || panel.open || host.hidden) return;
    const bounds = iframe.getBoundingClientRect();
    const top = Math.max(bounds.top, 0);
    const bottom = Math.min(bounds.bottom, window.innerHeight);
    const left = Math.max(bounds.left, 0);
    const right = Math.min(bounds.right, window.innerWidth);
    if (current?.isConnected && (editor.hasFocus() || context.contains(root.activeElement))) {
      const r = current.getBoundingClientRect();
      const x = Math.max(bounds.left + r.left, left);
      const y = Math.max(bounds.top + r.top, top);
      const width = Math.min(bounds.left + r.right, right) - x;
      const height = Math.min(bounds.top + r.bottom, bottom) - y;
      if (width > 0 && height > 0 && context.querySelector("button:not(.options):not(:disabled)")) {
        outline.hidden = false;
        Object.assign(outline.style, {left:x+"px", top:y+"px", width:width+"px", height:height+"px"});
        context.hidden = false;
        const w = context.offsetWidth;
        const h = context.offsetHeight;
        const above = y - h - 3;
        const below = y + height + 3;
        if (w > right - left || (above < top && below + h > bottom)) context.hidden = true;
        else Object.assign(context.style, {left:Math.max(left, right-w-8)+"px", top:(above >= top ? above : below)+"px"});
      }
    }
  }

  syncTheme();
  themeChanges.addEventListener("change", syncTheme, {signal});
  window.addEventListener("storage", event => {
    if (event.key === THEME || !event.key) syncTheme();
    if (event.key === FAVORITES || !event.key) {
      ids = favoriteKeys();
      renderFavorites();
    }
  }, {signal});
  window.addEventListener("scroll", schedule, {capture:true, signal});
  window.addEventListener("resize", schedule, {signal});
  editor.getWin().addEventListener("scroll", schedule, {capture:true, signal});
  const resize = new ResizeObserver(schedule);
  resize.observe(editor.getContainer());
  resize.observe(host);
  resize.observe(panel);
  refresh();
  return {
    host, refresh,
    destroy() {
      listeners.abort();
      clearTheme?.();
      resize.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      panel.close();
      host.remove();
    }
  };
}
