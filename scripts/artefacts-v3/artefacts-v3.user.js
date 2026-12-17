// ==UserScript==
// @name Migration des artefacts CEL vers la V3
// @namespace cel
// @version 1.1.0
// @description Convertit les artefacts V2 et V2.5 dans les zones data-e-id et encadre les zones modifiées.
// @match https://coursebuilder.centrefran.co/*
// @grant none
// @run-at document-idle
// @noframes
// ==/UserScript==

(() => {
  "use strict";

  const services = [
    {
      texte: "Google",
      libelle: /^(?:version (?:G Suite|Google Workspace)|Google)$/i,
      descriptions: {
        "document google docs": "docx",
        "document google sheets": "xlsx",
        "document google slides": "pptx",
      },
      images: { docx: "document", xlsx: "sheet", pptx: "slide" },
    },
    {
      texte: "Microsoft",
      libelle: /^(?:version (?:O365|Microsoft 365)|Microsoft)$/i,
      descriptions: {
        "document word en ligne": "docx",
        "document excel en ligne": "xlsx",
        "document powerpoint en ligne": "pptx",
      },
      images: { docx: "word", xlsx: "excel", pptx: "powerpoint" },
    },
    {
      texte: "document PDF",
      libelle: /^document PDF$/i,
      descriptions: { "document pdf": "pdf" },
      images: { pdf: "pdf" },
    },
  ];

  function normaliser(texte) {
    return texte.trim().replace(/\s+/g, " ").toLowerCase();
  }

  // Lire le type avant de remplacer la description, sans toucher au titre du document.
  const suffixe = /\(([^()]+)(,\s*nouvel\s+onglet\s*\)\s*)$/i;

  function analyserLien(lien) {
    const texte = normaliser(lien.textContent);
    const service = services.find((candidat) => candidat.libelle.test(texte));
    if (
      !service ||
      !lien.matches(".artefact-link-v2CelMed, .artefact-link-v3CelMed") ||
      lien.querySelector(":not(span, img)") ||
      lien.querySelectorAll("img").length > 1
    ) return null;

    const description = normaliser(lien.title.match(suffixe)?.[1] ?? "");
    const type = Object.hasOwn(service.descriptions, description) ? service.descriptions[description] : undefined;
    if (description && !type && description !== normaliser("version " + service.texte)) return null;
    return { lien, service, type: type ?? (service.images.pdf ? "pdf" : undefined) };
  }

  function convertirLien({ lien, service }, type) {
    lien.classList.replace("artefact-link-v2CelMed", "artefact-link-v3CelMed");
    if (type !== "pdf" && lien.hasAttribute("title")) {
      lien.title = lien.title.replace(suffixe, "(version " + service.texte + "$2");
    }
    lien.target = "_blank";
    lien.relList.add("noopener");

    const libelle = lien.querySelector("span") ?? lien.ownerDocument.createElement("span");
    const image = lien.querySelector("img") ?? lien.ownerDocument.createElement("img");
    libelle.textContent = service.texte;
    image.classList.remove("artefact-img-v2CelMed");
    image.classList.add("artefact-img-v3CelMed");
    if (!image.getAttribute("src")) {
      image.setAttribute("src", "../img/file-" + service.images[type] + "-box.png");
    }
    image.alt = "";
    lien.replaceChildren(libelle, image);
  }

  // U+2060 est le caractère HTML &NoBreak; (sans espace visible).
  function ajouterNoBreak(element) {
    const suivant = element.nextSibling;
    if (suivant?.nodeType === Node.TEXT_NODE && /^\s*\u2060/.test(suivant.data)) return;
    element.after("\u2060");
  }

  function separerLiens(lien, suivant) {
    const virgule = lien.nextSibling;
    if (virgule?.nodeType === Node.TEXT_NODE && virgule.nextSibling === suivant &&
        /^\s*\u2060?\s*,\s*$/.test(virgule.data)) {
      const separateur = lien.ownerDocument.createElement("span");
      separateur.textContent = ", ";
      virgule.replaceWith(separateur);
    }
    ajouterNoBreak(lien);
  }

  function convertirBloc(bloc) {
    const liens = [...bloc.querySelectorAll("a")].map(analyserLien);
    if (!liens.length || liens.includes(null) || bloc.querySelector(".artefact-v2CelMed")) return false;

    // Les deux liens décrivent le même fichier. Le composant Astro utilise docx par défaut.
    const type = liens.find((entree) => entree.type)?.type ?? "docx";
    if (liens.some((entree) => (entree.type && entree.type !== type) || !entree.service.images[type])) {
      return false;
    }

    bloc.classList.replace("artefact-v2CelMed", "artefact-v3CelMed");
    for (const [index, entree] of liens.entries()) {
      convertirLien(entree, type);
      if (index < liens.length - 1) separerLiens(entree.lien, liens[index + 1].lien);
    }
    ajouterNoBreak(bloc);
    return true;
  }

  const stabiliteMs = 2500;
  const cible = "[data-e-id] span.artefact-v2CelMed";
  const enChargement = [
    '[aria-busy="true"] [data-e-id]',
    '[data-e-id][aria-busy="true"]',
    '[data-e-id] [aria-busy="true"]',
  ].join(", ");

  function convertirPage(doc) {
    const zones = new Set();
    let convertis = 0;
    let ignores = 0;
    for (const bloc of doc.querySelectorAll(cible)) {
      if (convertirBloc(bloc)) {
        zones.add(bloc.closest("[data-e-id]"));
        convertis++;
      } else {
        console.warn("Artefact CEL non reconnu, laissé intact", bloc);
        ignores++;
      }
    }

    for (const zone of zones) {
      zone.style.outline = "2px solid red";
      zone.style.outlineOffset = "3px";
    }
    if (convertis || ignores) {
      console.info("Artefacts CEL V3", { convertis, ignores, zonesModifiees: zones.size });
    }
  }

  function contientZone(noeud) {
    return noeud.nodeType === Node.ELEMENT_NODE &&
      (noeud.matches("[data-e-id]") || noeud.querySelector("[data-e-id]"));
  }

  function toucheZone(mutation) {
    const element = mutation.type === "characterData" ? mutation.target.parentElement : mutation.target;
    if (mutation.attributeName === "data-e-id" || element?.closest?.("[data-e-id]")) return true;
    if (mutation.attributeName === "aria-busy") return contientZone(element);
    return mutation.type === "childList" &&
      ([...mutation.addedNodes].some(contientZone) || [...mutation.removedNodes].some(contientZone));
  }

  // CourseBuilder peut réécrire le contenu sans changer le nombre de crayons.
  function surveiller(doc) {
    let minuterie;
    const observateur = new MutationObserver((mutations) => {
      if (mutations.some(toucheZone)) attendre();
    });

    function attendre() {
      clearTimeout(minuterie);
      if (!doc.querySelector(cible)) return;
      minuterie = setTimeout(() => {
        if (doc !== documentEditeur() || doc.readyState !== "complete" || doc.querySelector(enChargement)) return;
        convertirPage(doc);
        // Ne pas relancer le délai à cause de nos propres modifications.
        observateur.takeRecords();
      }, stabiliteMs);
    }

    observateur.observe(doc, {
      subtree: true, childList: true, characterData: true,
      attributeFilter: ["data-e-id", "aria-busy", "class", "href", "title", "src"],
    });
    attendre();
    return () => {
      clearTimeout(minuterie);
      observateur.disconnect();
    };
  }

  function documentEditeur() {
    const cadre = document.querySelector("iframe#editorFrame");
    return cadre ? cadre.contentDocument : document;
  }

  // Après le chargement de la page, suivre aussi les rechargements du cadre du cours.
  function demarrer() {
    let arreter;
    function suivreEditeur() {
      arreter?.();
      const doc = documentEditeur();
      if (!doc) {
        console.warn("Artefacts CEL V3 — Le contenu du cadre editorFrame est inaccessible.");
      } else if (doc.readyState === "complete") {
        arreter = surveiller(doc);
      }
    }
    document.addEventListener("load", (event) => {
      if (event.target.matches?.("iframe#editorFrame")) suivreEditeur();
    }, true);
    suivreEditeur();
  }

  if (document.readyState === "complete") demarrer();
  else window.addEventListener("load", demarrer, { once: true });
})();
