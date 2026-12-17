import { readJson } from "./d2l.mjs";

const prop = name => typeof name === "string" && /^data-prop-[a-z][a-z0-9-]{0,80}$/.test(name);
const id = name => typeof name === "string" && /^[\w-]+$/.test(name);
const valueOf = option => Array.isArray(option) ? option[0] : option;

function validField(field) {
  if (!prop(field?.attribute) || typeof field.label !== "string") return false;
  if (field.type === "text") return field.editGroups === undefined;
  if (field.type !== "select" || !Array.isArray(field.options)) return false;
  if (!field.options.every(option => typeof option === "string" || Array.isArray(option) &&
      option.length === 2 && option.every(part => typeof part === "string"))) return false;
  return field.editGroups === undefined || Array.isArray(field.editGroups) &&
    field.editGroups.every(group => Array.isArray(group) &&
      group.every(value => value === null || typeof value === "string"));
}

export function validateCatalog(catalog) {
  if (catalog?.version !== 1 || !Array.isArray(catalog.entries) || !Array.isArray(catalog.components))
    throw new Error("Catalogue invalide ou version non prise en charge.");
  const keys = new Set();
  for (const item of catalog.components) {
    const key = item && item.type + ":" + item.name;
    if (!id(item?.name) || !id(item.type) || keys.has(key) ||
        (item.label !== undefined && typeof item.label !== "string"))
      throw new Error("Définition de composant invalide ou dupliquée.");
    if (!Array.isArray(item.fields) || !item.fields.every(validField) ||
        new Set(item.fields.map(field => field.attribute)).size !== item.fields.length)
      throw new Error(`Options invalides pour ${key}.`);
    keys.add(key);
  }
  const ids = new Set();
  for (const entry of catalog.entries) {
    if (!id(entry?.id) || ids.has(entry.id) || !id(entry.type) || !id(entry.name) || typeof entry.label !== "string" ||
        typeof entry.html !== "string" || !keys.has(entry.type + ":" + entry.name) ||
        (entry.uniqueAttributes !== undefined &&
          (!Array.isArray(entry.uniqueAttributes) || !entry.uniqueAttributes.every(prop))))
      throw new Error("Entrée de catalogue invalide ou dupliquée.");
    ids.add(entry.id);
  }
  return catalog;
}

export async function loadCatalog(url, signal) {
  return validateCatalog(await readJson(url, signal));
}

export function fieldsFor(component, props) {
  return (component?.fields || []).map(field => {
    if (!field.editGroups) return field;
    const group = field.editGroups.find(values => values.includes(props[field.attribute] ?? null));
    return {
      ...field, allowDefault: Boolean(group?.includes(null)),
      options: field.options.filter(option => group?.includes(valueOf(option))),
    };
  });
}

export function validateChanges(component, props, changes) {
  const fields = fieldsFor(component, props);
  for (const [name, value] of Object.entries(changes)) {
    const field = fields.find(field => field.attribute === name);
    if (!field || name === "data-prop-modalid" || (value !== null && typeof value !== "string"))
      throw new Error("Option de composant non modifiable.");
    if ((props[name] ?? null) === value) continue;
    if (value === null ? field.allowDefault === false :
        value.length > 500 || field.type === "select" && !field.options.some(option => valueOf(option) === value))
      throw new Error(`Valeur incompatible pour « ${field.label} ».`);
  }
}

function checkFragment(fragment) {
  if (fragment.querySelector("script, iframe, object, embed, base, meta, link, style, template, form, svg, math, noscript"))
    throw new Error("Le fragment du catalogue contient du HTML actif interdit.");
  for (const element of fragment.querySelectorAll("*")) {
    if (element.localName.includes("-")) throw new Error("Élément personnalisé interdit dans le fragment.");
    for (const { name, value } of element.attributes) {
      const compact = value.replace(/[\x00-\x20]/g, "");
      if (/^(on|data-mce-)|^(is|srcdoc|srcset|formaction)$/i.test(name) ||
          name === "style" && /url\(|expression\(|@import|\\/i.test(compact) ||
          /^(href|src|action|poster|background|xlink:href)$/i.test(name) &&
          /^[a-z][\w+.-]*:/i.test(compact) && !/^(https?|mailto|tel):/i.test(compact))
        throw new Error("Le fragment contient un attribut actif ou une adresse interdite.");
    }
  }
}

function instantiate(entry) {
  const template = document.createElement("template");
  template.innerHTML = entry.html;
  const fragment = template.content;
  checkFragment(fragment);
  const target = [...fragment.querySelectorAll("[data-component]")].find(node =>
    node.dataset.component === entry.name && (node.dataset.componentType || "site") === entry.type);
  if (!target) throw new Error("Le fragment ne contient pas le composant attendu.");
  for (const name of entry.uniqueAttributes || []) {
    const uuid = crypto.randomUUID();
    for (const node of fragment.querySelectorAll(`[${name}]`)) node.setAttribute(name, uuid);
  }
  for (const slot of fragment.querySelectorAll("span[data-slot].mceEditable")) {
    slot.setAttribute("data-placeholder", "\u00a0");
    if (!slot.children.length && !slot.textContent.trim()) slot.textContent = "\u00a0";
  }
  // TinyMCE normalise cette espace à la perte de focus. L’inclure dans
  // l’insertion évite un niveau d’annulation supplémentaire en plein écran.
  if (entry.id === "med-boite") {
    const text = target.querySelector("[data-slot] p > strong:first-child")?.nextSibling;
    if (text?.nodeType === 3) text.data = text.data.replace(/^ /, "\u00a0");
  }
  const props = Object.fromEntries([...target.attributes].filter(attr => prop(attr.name))
    .map(({ name, value }) => [name, value]));
  return { template, target, props };
}

export function prepare(entry) {
  const { template, props } = instantiate(entry);
  return { html: template.innerHTML, props };
}

export function buildFragment(entry, component, changes = {}) {
  const { template, target, props } = instantiate(entry);
  validateChanges(component, props, changes);
  for (const [name, value] of Object.entries(changes)) {
    if (entry.uniqueAttributes?.includes(name)) throw new Error("Identifiant non modifiable.");
    if (value === null) target.removeAttribute(name);
    else target.setAttribute(name, value);
  }
  return template.innerHTML;
}

const families = {
  grid: {label: "Colonnes", ids: ["med-grid-equal", "med-grid-left", "med-grid-right", "med-grid-triple"]},
  mediaimage: {label: "Média et texte", ids: ["med-mediaimage-image", "med-mediaimage-video"]},
  artefact: {label: "Document", ids: ["med-artefact", "med-artefact-pdf"]},
};

export const formats = {docx: "Word", xlsx: "Excel", pptx: "PowerPoint", pdf: "PDF"};

// La vue conserve les entrées originales pour l’insertion et les anciens favoris.
export function catalogChoices(catalog) {
  const choices = [];
  const groups = new Map();
  for (const entry of catalog.entries) {
    const family = entry.type === "med" && families[entry.name];
    const item = {id: entry.id, name: entry.name, type: entry.type, label: entry.label, entry};
    if (!family || !family.ids?.includes(entry.id)) {
      choices.push(item);
      continue;
    }
    if (!groups.has(entry.name)) {
      const group = {id: "group-" + entry.name, type: entry.type, name: entry.name,
        label: family.label, variants: []};
      choices.push(group);
      groups.set(entry.name, group);
    }
    const variants = groups.get(entry.name).variants;
    if (entry.id === "med-artefact") {
      const component = catalog.components.find(c => c.type === entry.type && c.name === entry.name);
      let props;
      try {
        props = prepare(entry).props;
      } catch {
        // L’insertion signalera l’erreur sans bloquer les autres composants.
        variants.push(item);
        continue;
      }
      const field = fieldsFor(component, props).find(f => f.attribute === "data-prop-type");
      const office = field?.options?.map(valueOf).filter(value => ["docx", "xlsx", "pptx"].includes(value));
      if (office?.length) {
        for (const format of office) variants.push({...item, format, label: formats[format],
          id: format === "docx" ? entry.id : entry.id + "-" + format});
        continue;
      }
    }
    variants.push(item);
  }
  for (const group of groups.values()) {
    const order = families[group.name].ids;
    group.variants.sort((a, b) => order.indexOf(a.entry.id) - order.indexOf(b.entry.id));
  }
  return choices;
}
