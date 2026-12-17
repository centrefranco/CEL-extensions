import { actionPlan, editableZone, runAction } from "./actions.mjs";
export { capabilities, setCatalog } from "./actions.mjs";

const sources = new WeakMap();
const bankSelector = "main.content-bank, [data-shared-content], [data-i18n-default], td[data-i18n-key]";

// TinyMCE peut recréer le body sans recopier les attributs du document source.
function sourceBody(editor) {
  const source = editor.getElement()?.value;
  if (typeof source !== "string" || !/^\s*(?:<!doctype[^>]*>\s*)?<(?:html|body)(?:\s|>)/i.test(source)) return null;
  if (sources.get(editor)?.source !== source) {
    const body = new DOMParser().parseFromString(source, "text/html").body;
    sources.set(editor, { source, body });
  }
  return sources.get(editor).body;
}

function isBankUrl(url) {
  try {
    const file = new URL(url);
    const path = file.searchParams.get("fid") || file.pathname;
    return /\/shared-content\//i.test(decodeURIComponent(path));
  } catch { return false; }
}

export function pageInfo(editor) {
  const urls = new Set();
  let frame = window;
  while (frame) {
    try {
      urls.add(frame.location.href);
      if (frame.parent === frame) break;
      frame = frame.parent;
    } catch { break; }
  }
  const body = editor.getBody();
  const doc = editor.getDoc();
  const source = sourceBody(editor);
  // La base de l’iframe peut encore désigner la page précédente après
  // une navigation D2L sans rechargement. Les cadres actifs font autorité.
  if (!/\/d2l\//i.test(doc.baseURI) || isBankUrl(doc.baseURI)) urls.add(doc.baseURI);
  const bodies = [body, source].filter(Boolean);
  const signatures = bodies.filter(node => node.hasAttribute("data-cel-template"));
  const codes = new Set(bodies.map(node => node.dataset.celCourseCode).filter(Boolean));
  const compatible = !!signatures.length && signatures.every(node => node.dataset.celTemplate === "handlebars")
    && codes.size <= 1 && ![...urls].some(isBankUrl) && !bodies.some(node => node.querySelector(bankSelector));
  for (const root of [doc.head, source?.ownerDocument.head]) {
    for (const link of root?.querySelectorAll("link[href],script[src]") || []) {
      try {
        const url = new URL(link.getAttribute("href") || link.getAttribute("src"), doc.baseURI);
        if (/\/(?:editor\.css|loader\.js)$/i.test(url.pathname)) urls.add(url.href);
      } catch { /* Le lien relatif d’un aperçu peut être irrésolvable. */ }
    }
  }
  return {
    compatible, urls: [...urls], courseCode: [...codes][0] || "",
    readonly: !!editor.mode?.isReadOnly(),
    fullscreen: !!editor.plugins?.fullscreen?.isFullscreen()
  };
}

// Au relâchement sur un cadre ou entre deux blocs, TinyMCE peut perdre
// son curseur temporaire et insérer au début du slot. Replacer le curseur
// avant l’insertion native conserve le déplacement et son historique.
function positionDrop(editor, block, target, clientY) {
  const host = target.closest("[contenteditable]");
  const frame = host?.matches(block) ? host : null;
  if (!frame && !target.matches("[data-slot]")) return;
  const parent = frame ? frame.parentElement : target;
  if (!editableZone(editor, parent)?.hasAttribute("data-slot")) return;

  let next;
  if (frame) {
    const rect = frame.getBoundingClientRect();
    next = clientY < rect.top + rect.height / 2 ? frame : frame.nextSibling;
  } else {
    const children = [...parent.children].filter(node => !node.hasAttribute("data-mce-bogus"));
    const index = children.findIndex(node => node.getBoundingClientRect().top >= clientY);
    next = children[index];
    const previous = index < 0 ? children.at(-1) : children[index - 1];
    if (previous && previous.getBoundingClientRect().bottom > clientY) return;
  }
  const offset = next ? [...parent.childNodes].indexOf(next) : parent.childNodes.length;
  editor.selection.setCursorLocation(parent, offset);
}

export function bindBlockDrop(editor) {
  const block = '[contenteditable="false"]:is([data-component],.d2l-element,.d2l-practice)';
  let source, frame;

  function start({target}) {
    cancelAnimationFrame(frame);
    source = target.matches?.(block) && editor.dom.isBlock(target) ? target : null;
  }

  function clear() {
    source = null;
  }

  function drop(event) {
    const {target, clientY} = event;
    if (!source?.isConnected || editor.mode.isReadOnly() || event.isDefaultPrevented() ||
        !Number.isFinite(clientY) || source.contains(target)) return;

    // Mesurer au dépôt pour conserver tout défilement volontaire pendant le glissement.
    const win = editor.getWin();
    const top = win.scrollY;
    const pageTop = window.scrollY;
    const restore = () => {
      if (editor.removed || win !== editor.getWin()) return;
      if (win.scrollY < top) win.scrollTo({top, behavior: "instant"});
      if (window.scrollY < pageTop) window.scrollTo({top: pageTop, behavior: "instant"});
    };
    frame = requestAnimationFrame(() => {
      restore();
      frame = requestAnimationFrame(restore);
    });
    positionDrop(editor, block, target, clientY);
  }

  editor.on("dragstart", start);
  editor.on("drop", drop, true);
  editor.on("dragend SetContent", clear);
  return () => {
    cancelAnimationFrame(frame);
    editor.off("dragstart", start);
    editor.off("drop", drop);
    editor.off("dragend SetContent", clear);
  };
}

export function targets(editor) {
  const body = editor.getBody();
  const nodes = [];
  let node = editor.selection.getNode();
  if (node?.closest?.(".d2l-element,.d2l-practice")) return nodes;
  while (node && node !== body && body.contains(node)) {
    if (node.matches?.("[data-component]")) nodes.push(node);
    node = node.parentElement;
  }
  return nodes;
}

function context(editor) {
  if (!editor.initialized || editor.removed || !editor.getBody()?.isConnected)
    throw new Error("L’éditeur a été fermé. Rouvrez le menu.");
  const info = pageInfo(editor);
  if (!info.compatible || info.readonly)
    throw new Error("Cette page n’est pas modifiable avec Composants CEL.");
  return JSON.stringify(info);
}

export function capture(editor) {
  const key = context(editor);
  return {
    editor, key, body: editor.getBody(), content: editor.getContent(),
    bookmark: editor.selection.getBookmark(2, true)
  };
}

function restore(session, node) {
  const { editor, key, body, content } = session;
  if (context(editor) !== key || editor.getBody() !== body || editor.getContent() !== content ||
      (node && !body.contains(node))) {
    throw new Error("Le contenu a changé. Rouvrez le menu.");
  }
  editor.focus();
  return editor;
}

function transact(editor, operation) {
  editor.undoManager.transact(operation);
  editor.nodeChanged();
  editor.setDirty(true);
  editor.dispatch("input");
  editor.dispatch("change");
}

function zoneAt(editor, container, block) {
  const node = container.nodeType === 1 ? container : container.parentElement;
  return editableZone(editor, node, block);
}

export function insert(session, html) {
  const editor = restore(session);
  const template = document.createElement("template");
  template.innerHTML = html;
  // Un paragraphe distinct permet de déplacer la paire sans emporter le texte voisin.
  const button = template.content.firstElementChild;
  if (button?.matches('[data-component="modalbtn"]') && button.nextElementSibling?.matches('[data-component="modalbox"]')) {
    const paragraph = document.createElement("p");
    button.before(paragraph);
    paragraph.append(button);
    html = template.innerHTML;
  }
  const blocks = editor.schema.getBlockElements();
  const block = [...template.content.children].some(node => blocks[node.localName]);
  editor.selection.moveToBookmark(session.bookmark);
  const range = editor.selection.getRng().cloneRange();
  const start = zoneAt(editor, range.startContainer, block);
  if (!start || start !== zoneAt(editor, range.endContainer, block))
    throw new Error("Placez le curseur dans une seule zone de contenu compatible, hors des champs protégés.");
  range.collapse(true);
  // TinyMCE maintient une sélection hors écran sur les objets non éditables.
  // Sa libération peut déplacer le curseur hors du slot au premier setRng.
  editor.selection.setRng(range.cloneRange());
  if (zoneAt(editor, editor.selection.getRng().startContainer, block) !== start)
    editor.selection.setRng(range);
  const cursor = editor.selection.getRng();
  if (!cursor.collapsed || zoneAt(editor, cursor.startContainer, block) !== start)
    throw new Error("Impossible de rétablir le curseur dans cette zone.");
  if (block) {
    const tail = cursor.cloneRange();
    tail.setEnd(start, start.childNodes.length);
    if (!tail.toString().trim() && !tail.cloneContents().querySelector("[data-component],p br"))
      html += "<p><br></p>";
  }
  transact(editor, () => editor.insertContent(html));
}

export function update(session, node, changes) {
  const editor = restore(session, node);
  const fields = Object.entries(changes).filter(([name, value]) => node.getAttribute(name) !== value);
  if (!fields.length) return;
  if (!node.matches("[data-component]") || node.closest(".d2l-element,.d2l-practice") ||
      fields.some(([key, value]) => !/^data-prop-[a-z][a-z0-9-]*$/.test(key) ||
        key === "data-prop-modalid" || (value !== null && typeof value !== "string")))
    throw new Error("Option non modifiable.");
  if (node.dataset.componentType === "med") {
    const name = node.dataset.component;
    const current = node.getAttribute("data-prop-type");
    const next = changes["data-prop-type"];
    if ((name === "mediaimage" && fields.some(([attr]) => attr === "data-prop-media-type")) ||
        (next !== undefined && ((name === "grid" && (current === "triple") !== (next === "triple")) ||
          (name === "artefact" && (current === "pdf") !== (next === "pdf")))))
      throw new Error("Insérez une nouvelle variante pour changer la structure.");
  }
  transact(editor, () => {
    for (const [name, value] of fields) editor.dom.setAttrib(node, name, value);
  });
}

export function act(session, node, action) {
  const editor = restore(session, node);
  const plan = actionPlan(editor, node);
  if (!Object.hasOwn(plan.allowed, action) || !plan.allowed[action] || !["up", "down", "remove"].includes(action))
    throw new Error(plan.allowed.reason || "Action indisponible dans cette zone.");
  const apply = runAction(editor, plan, node, action);
  transact(editor, apply);
}
