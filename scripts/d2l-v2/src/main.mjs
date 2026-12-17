import { resolveCourse, listFiles, editUrl, groupFiles } from "./d2l.mjs";
import { loadCatalog, prepare, fieldsFor, buildFragment, validateChanges } from "./catalogue.mjs";
import { bindBlockDrop, pageInfo, setCatalog, targets, capabilities, capture, insert, act, update } from "./editor.mjs";
import { createUI } from "./ui.mjs";

function contextKey(info) {
  return JSON.stringify([info.courseCode, info.urls]);
}

function editable(info) {
  return info.compatible && !info.readonly;
}

function mount(editor, info) {
  const key = contextKey(info);
  const controller = new AbortController();
  const { signal } = controller;
  const container = editor.getContainer();
  let coursePromise, filesPromise, frame, request = 0;

  function course() {
    return coursePromise ??= resolveCourse(info.urls, signal).catch(error => {
      coursePromise = null;
      throw error;
    });
  }

  function check() {
    const current = pageInfo(editor);
    if (signal.aborted || editor.removed || !editable(current) || key !== contextKey(current)
      || window.__celComponentsPrototype) {
      throw new Error("Le contexte a changé. Rouvrez le menu dans le cours actif.");
    }
  }

  function definition(type, name) {
    return api.catalog?.components.find(component => component.type === type && component.name === name);
  }

  const api = {
    catalog: null, error: "", check,
    async reload() {
      const id = ++request;
      api.error = "";
      refresh();
      try {
        const { catalogUrl } = await course();
        const catalog = await loadCatalog(catalogUrl, signal);
        if (signal.aborted || id !== request) return;
        check();
        api.catalog = catalog;
        setCatalog(editor, catalog);
      } catch (error) {
        if (signal.aborted || id !== request) return;
        api.error = error.message;
      }
      refresh();
    },
    async files(force = false) {
      try {
        check();
        const context = await course();
        if (!context.orgUnitId) throw new Error("Ouvrez une page du cours dans D2L pour modifier les fichiers partagés.");
        if (force) filesPromise = null;
        const files = await (filesPromise ??= listFiles(context, signal).catch(error => {
          filesPromise = null;
          throw error;
        }));
        check();
        const sources = [...new Set([...editor.getBody().querySelectorAll("[data-component][data-prop-source]")]
          .map(node => node.dataset.propSource).filter(file => /^[\w-]+\.html$/i.test(file)))];
        const groups = groupFiles(files, sources);
        for (const group of groups) {
          for (const file of group.files) file.href = editUrl(context, file.name);
        }
        const missing = sources.filter(name => !files.includes(name));
        return { groups, missing, error: "" };
      } catch (error) {
        return { groups: [], error: error.message };
      }
    },
    targets: () => targets(editor),
    capabilities: node => capabilities(editor, node),
    capture() {
      check();
      return capture(editor);
    },
    form(item) {
      const node = item.nodeType === 1;
      const type = node ? item.dataset.componentType || "site" : item.type;
      const name = node ? item.dataset.component : item.name;
      const component = definition(type, name);
      const props = node ? Object.fromEntries([...item.attributes]
        .filter(attr => attr.name.startsWith("data-prop-")).map(attr => [attr.name, attr.value]))
        : prepare(item).props;
      return { label: node ? component?.label || name : item.label,
        fields: fieldsFor(component, props), props, editNote: component?.editNote || "" };
    },
    insert(session, entry, changes = {}) {
      check();
      if (!api.catalog?.entries.includes(entry)) throw new Error("Cette entrée a changé. Rouvrez le catalogue.");
      insert(session, buildFragment(entry, definition(entry.type, entry.name), changes));
    },
    update(session, node, changes) {
      check();
      const component = definition(node.dataset.componentType || "site", node.dataset.component);
      if (!component) throw new Error("Aucun réglage disponible pour ce composant.");
      validateChanges(component, api.form(node).props, changes);
      update(session, node, changes);
    },
    act(session, node, action) {
      check();
      act(session, node, action);
    },
  };

  // Après la sélection d’un bloc, TinyMCE redonne le focus au début du
  // slot parent. Réactiver seulement l’iframe conserve la sélection native.
  function preserveBlockFocus(event) {
    if (event.command !== "mceFocus" || event.value === true || !editor.iframeElement || editor.mode.isReadOnly()) return;
    const block = editor.selection.getNode();
    if (!block.matches('[contenteditable="false"][data-mce-selected]:is([data-component],.d2l-element,.d2l-practice)') ||
        !block.parentElement?.closest("[contenteditable]")?.matches('[data-slot][contenteditable="true"]')) return;
    event.preventDefault();
    if (!editor.hasFocus()) editor.getWin().focus();
    editor.focus(true);
  }

  const ui = createUI(editor, api);
  const unbindDrop = bindBlockDrop(editor);
  function refresh() {
    if (frame || signal.aborted) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!editor.removed && ui.host.isConnected) ui.refresh();
    });
  }
  const events = "focus NodeChange SelectionChange Undo Redo input SetContent";
  editor.on("BeforeExecCommand", preserveBlockFocus);
  editor.on(events, refresh);
  api.reload();
  return {
    key, container, doc: editor.getDoc(), host: ui.host,
    destroy() {
      controller.abort();
      unbindDrop();
      cancelAnimationFrame(frame);
      editor.off("BeforeExecCommand", preserveBlockFocus);
      editor.off(events, refresh);
      ui.destroy();
    },
  };
}

function start() {
  const mounted = new Map();
  const watched = new Set();
  const events = "init remove SwitchMode FullscreenStateChanged SetContent";
  let manager, timer;
  const fastUntil = Date.now() + 10_000;

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(scan, 0);
  }

  function unmount(editor) {
    mounted.get(editor)?.destroy();
    mounted.delete(editor);
  }

  function scan() {
    clearTimeout(timer);
    if (window.__celComponentsPrototype) {
      console.warn("Composants CEL v2 en pause. Désactivez la v1 puis actualisez la page.");
      stop();
      return;
    }
    if (manager !== window.tinymce) {
      manager?.off?.("AddEditor RemoveEditor", schedule);
      manager = window.tinymce;
      manager?.on?.("AddEditor RemoveEditor", schedule);
    }
    const editors = new Set(manager?.get?.() || []);
    const fullscreen = [...editors].find(editor => !editor.removed && editor.plugins?.fullscreen?.isFullscreen());
    for (const editor of watched) {
      if (editors.has(editor) && !editor.removed) continue;
      editor.off(events, schedule);
      unmount(editor);
      watched.delete(editor);
    }
    for (const editor of editors) {
      if (editor.removed) continue;
      if (!watched.has(editor)) {
        watched.add(editor);
        editor.on(events, schedule);
      }
      if (!editor.initialized || !editor.getBody()) continue;
      try {
        const info = pageInfo(editor);
        const toolbar = mounted.get(editor);
        const container = editor.getContainer();
        if (toolbar && (!editable(info) || toolbar.key !== contextKey(info)
          || container !== toolbar.container || toolbar.doc !== editor.getDoc() || !toolbar.host.isConnected)) unmount(editor);
        if (!mounted.has(editor) && editable(info) && container?.isConnected)
          mounted.set(editor, mount(editor, info));
        const active = mounted.get(editor);
        if (!active) continue;
        const host = active.host;
        const hidden = !!fullscreen && fullscreen !== editor;
        if (host.hidden !== hidden) host.hidden = hidden;
        // Le mode plein écran ne montre que le conteneur TinyMCE.
        // Déplacer la même barre préserve l’instance et l’historique.
        if (info.fullscreen && host.parentNode !== container) {
          container.prepend(host);
          host.setAttribute("data-fullscreen", "");
        } else if (!info.fullscreen && host.parentNode === container) {
          host.removeAttribute("data-fullscreen");
          container.before(host);
        }
      } catch (error) {
        unmount(editor);
        console.warn("Composants CEL v2", error.message);
      }
    }
    timer = setTimeout(scan, !manager && Date.now() < fastUntil ? 150 : 1500);
  }

  function stop() {
    clearTimeout(timer);
    manager?.off?.("AddEditor RemoveEditor", schedule);
    for (const editor of watched) {
      editor.off(events, schedule);
      unmount(editor);
    }
    watched.clear();
    window.removeEventListener("popstate", schedule);
    window.removeEventListener("pageshow", schedule);
    delete window.__celComponentsV2;
  }

  window.__celComponentsV2 = { stop };
  window.addEventListener("popstate", schedule);
  window.addEventListener("pageshow", schedule);
  scan();
}

if (!window.__celComponentsV2) start();
