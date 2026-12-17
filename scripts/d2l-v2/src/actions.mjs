const catalogs = new WeakMap();
const creator = ".d2l-element,.d2l-practice";
const modal = '[data-component="modalbtn"],[data-component="modalbox"]';
const envelopes = new Set(["accueil", "module", "trame", "layout", "guide", "boite-outils"]);
const componentKey = node => (node.dataset.componentType || "site") + ":" + node.dataset.component;

export function setCatalog(editor, catalog) {
  catalogs.set(editor, new Set(catalog.entries.map(entry => entry.type + ":" + entry.name)));
}

export function editableZone(editor, node, block = true) {
  const body = editor.getBody();
  if (!node || !body.contains(node) || node.closest(creator + ",[data-shared-content],.mce-offscreen-selection")) return null;
  const slot = node.closest("[data-slot]");
  if (slot) {
    if (!slot.matches('.mceEditable,[contenteditable="true"]') ||
        /^(?:mediaids?|mamid|id|sluuid|jwplayermediaid|src|href|image|\w*link)$/i.test(slot.dataset.slot)) return null;
    if (block && (slot.matches("span") || slot.dataset.slot === "starting-point-title")) return null;
  }
  if (block && node.closest("a,h1,h2,h3,h4,h5,h6,pre,code")) return null;
  const zone = slot || body;
  for (let current = node; current; current = current.parentElement) {
    if (current.matches('.mceNonEditable,[contenteditable="false"],[data-component]')) return null;
    if (current === zone) return zone;
  }
  return null;
}

function sibling(node, direction) {
  let next = node[direction];
  while (next?.nodeType === 3 && !next.textContent.trim()) next = next[direction];
  return next;
}
const previous = node => sibling(node, "previousSibling");
const following = node => sibling(node, "nextSibling");

// TinyMCE peut placer un bouton seul dans un paragraphe. Ne jamais déplacer
// le paragraphe si le bouton est entouré de texte ou de contenu indépendant.
function buttonRoot(button) {
  const parent = button.parentElement;
  if (!parent.matches("p")) return button;
  if (previous(button) || following(button)) return null;
  return parent;
}

function group(editor, node) {
  if (!node.matches(modal)) return [node];
  const id = node.getAttribute("data-prop-modalid");
  if (!id) return null;
  const pair = [...editor.getBody().querySelectorAll(modal)]
    .filter(el => el.getAttribute("data-prop-modalid") === id && !el.closest(".mce-offscreen-selection"));
  const [button, box] = pair;
  if (pair.length !== 2 || componentKey(button) !== "med:modalbtn" || componentKey(box) !== "med:modalbox") return null;
  const first = buttonRoot(button);
  return first && following(first) === box ? [first, box] : null;
}

function known(editor, node) {
  if (envelopes.has(node.dataset.component) || node.hasAttribute("data-slot")) return false;
  const catalog = catalogs.get(editor);
  return catalog?.has(componentKey(node) === "med:modalbtn" ? "med:modalbox" : componentKey(node));
}

function neighbor(editor, node) {
  if (!node || node.nodeType !== 1 || node.matches('[data-slot],.mceNonEditable:not([data-component]),[contenteditable="false"]:not([data-component]),' + creator)) return false;
  if (node.matches("[data-component]"))
    return known(editor, node) && !node.matches(modal) && !!editor.schema.getBlockElements()[node.localName];
  return node.matches("p,ul,ol,blockquote,table") && !node.querySelector(creator + "," + modal);
}

export function actionPlan(editor, node) {
  const allowed = { remove: false, up: false, down: false };
  const deny = reason => ({ allowed: { ...allowed, reason } });
  if (!node || !editor.getBody().contains(node) || !known(editor, node))
    return deny("Ce composant est protégé ou absent du catalogue.");
  const roots = group(editor, node);
  if (!roots) return deny("Le bouton et la fenêtre modale doivent être uniques et voisins.");
  const first = roots[0], last = roots.at(-1);
  const parent = first.parentElement;
  const block = roots.length > 1 || !!editor.schema.getBlockElements()[first.localName];
  if (!editableZone(editor, parent, block) || parent.closest("a"))
    return deny("Cette zone est protégée.");
  allowed.remove = true;
  if (block) {
    allowed.up = neighbor(editor, previous(first));
    allowed.down = neighbor(editor, following(last));
  }
  return { allowed, roots, first, last, parent };
}

export function capabilities(editor, node) {
  return actionPlan(editor, node).allowed;
}

export function runAction(editor, plan, node, action) {
  const { roots, first, last, parent } = plan;
  const index = [...parent.childNodes].indexOf(first);
  const target = roots.length > 1 && node.matches('[data-component="modalbtn"]') ? last : node;
  return () => {
    if (action === "remove") {
      for (const root of roots) root.remove();
      if (!parent.textContent.trim() && !parent.firstElementChild) {
        const br = editor.getDoc().createElement("br");
        if (parent.matches("body, div, section")) {
          const paragraph = editor.getDoc().createElement("p");
          paragraph.append(br);
          parent.append(paragraph);
          editor.selection.setCursorLocation(paragraph, 0);
          return;
        }
        parent.append(br);
      }
      editor.selection.setCursorLocation(parent, Math.min(index, parent.childNodes.length));
      return;
    }
    if (action === "up") last.after(previous(first));
    else first.before(following(last));
    editor.selection.select(target);
  };
}
