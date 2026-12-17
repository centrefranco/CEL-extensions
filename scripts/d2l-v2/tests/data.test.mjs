import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { resolveCourse, listFiles, editUrl, groupFiles } from "../src/d2l.mjs";
import { catalogChoices, validateCatalog, prepare, fieldsFor, buildFragment, validateChanges, loadCatalog } from "../src/catalogue.mjs";

const catalog = JSON.parse(await readFile(new URL("fixtures/catalogue.json", import.meta.url), "utf8"));
const entry = id => catalog.entries.find(item => item.id === id);
const component = name => catalog.components.find(item => item.name === name);
const origin = "https://d2l.example";
const course = { origin, orgUnitId: "253752", version: "1.49", path: "/content/enforced/253752-EAE4C-07-27-test/" };
const route = "/d2l/api/lp/1.49/253752/managefiles/?path=shared-content";

test("détection des cours sans fuite entre cadres ou offres", async t => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.mode, "same-origin");
    assert.equal(options.cache, "no-store");
    if (url.endsWith("versions/")) return Response.json({ LatestVersion: course.version });
    assert.equal(url, origin + "/d2l/api/lp/1.49/courses/253752");
    return Response.json({ Path: course.path });
  });
  for (const path of ["/d2l/le/content/253752/EditFile", "/d2l/le/lessons/253752/topics/34", "/d2l/lp/manageFiles/main.d2l?ou=253752"]) {
    const current = await resolveCourse(["about:blank", origin + path, "https://other.example/d2l/le/content/41/"]);
    assert.equal(current.catalogUrl, origin + course.path + "editor/catalogue.json");
    assert.equal(current.orgUnitId, course.orgUnitId);
  }
  await assert.rejects(resolveCourse([origin + "/d2l/le/content/1/?ou=2"]), /Plusieurs cours/);
  await assert.rejects(resolveCourse([origin + "/"]), /identifier/);
  const demo = await resolveCourse([origin + "/editor.css"]);
  assert.equal(demo.catalogUrl, origin + "/editor/catalogue.json");
  await assert.rejects(listFiles(demo), /Ouvrez/);
});

test("URL d’édition identique au lien de référence et chemins des sous-dossiers", () => {
  assert.equal(editUrl(course, "module1.html"), origin + "/d2l/lp/manageFiles/admin/newedit_file.d2l?fid=%252Fcontent%252Fenforced%252F253752-EAE4C-07-27-test%252Fshared-content%252Fmodule1.html&pfldid=%252Fcontent%252Fenforced%252F253752-EAE4C-07-27-test%252Fshared-content%252F&ou=253752&g=0");
  for (const name of ["cours.html", "locales.html", "module2.html", "français #1 + 50%.html"]) {
    const url = new URL(editUrl({ ...course, path: "/cours B", orgUnitId: "555" }, "Dossier test/" + name));
    const parent = "/cours B/shared-content/Dossier test/";
    assert.equal(decodeURIComponent(url.searchParams.get("fid")), parent + name);
    assert.equal(decodeURIComponent(url.searchParams.get("pfldid")), parent);
    assert.equal(url.searchParams.get("ou"), "555");
  }
  for (const name of ["x.txt", "../x.html", "/x.html", "a//x.html", "x\\a.html", "%2e%2e/x.html"])
    assert.throws(() => editUrl(course, name));
});

test("liste paginée, sous-dossiers, doublons et priorité au module actif", async t => {
  const file = Name => ({ Name, FileSystemObjectType: 2 });
  const pages = [
    { Objects: [file("module10.html"), file("cours.html"), { Name: "A", FileSystemObjectType: 1 }], Next: route + "&page=2" },
    { Objects: ["module10.html", "module1.html", "module2.html", "README.md", "../x.html"].map(file) },
    { Objects: [file("Test.html")] },
  ];
  t.mock.method(globalThis, "fetch", async url => {
    if (pages.length === 1) assert.equal(new URL(url).searchParams.get("path"), "shared-content/A");
    return Response.json(pages.shift());
  });
  const groups = groupFiles(await listFiles(course), ["module1.html", "absent.html"]);
  assert.deepEqual(groups.map(group => group.files.map(item => item.name)),
    [["module1.html"], ["cours.html"], ["module2.html", "module10.html", "A/Test.html"]]);
});

test("refus des boucles, des changements de cours/dossier et d’une ancienne API", async t => {
  let next;
  t.mock.method(globalThis, "fetch", async () => Response.json({ Next: next, Objects: [] }));
  for (next of [route, "https://external.example" + route, route + "/other", route.replace("253752", "100")])
    await assert.rejects(listFiles(course), /Pagination/);
  await assert.rejects(listFiles({ ...course, version: "1.9" }), /version/);
});

test("erreurs D2L et session expirée identifiables", async t => {
  let status;
  t.mock.method(globalThis, "fetch", async () => new Response("erreur", { status, headers: { "content-type": "text/html" } }));
  for (status of [403, 404, 200]) await assert.rejects(loadCatalog(origin), status === 200 ? /Session/ : new RegExp(status));
});

test("doublons et modifications de structure refusés, valeurs inconnues conservées", () => {
  assert.throws(() => validateCatalog({ ...catalog, entries: [...catalog.entries, catalog.entries[0]] }));
  assert.throws(() => validateCatalog({ ...catalog, version: 2 }));
  const grid = component("grid");
  const triple = { "data-prop-type": "triple" };
  assert.equal(fieldsFor(grid, triple)[0].allowDefault, false);
  assert.equal(fieldsFor(grid, {})[0].options.length, 3);
  for (const value of [null, "left"]) assert.throws(() => validateChanges(grid, triple, { "data-prop-type": value }));
  assert.throws(() => validateChanges(grid, triple, { "data-prop-modalid": "x" }));
  const old = { "data-prop-type": "ancien" };
  assert.doesNotThrow(() => validateChanges(grid, old, old));
});

test("catalogue propre à un autre cours, sans étiquette de définition", async t => {
  const note = { type: "site", name: "note" };
  const fields = [{ type: "text", attribute: "data-prop-tone", label: "Ton" }];
  const custom = {
    version: 1, components: [{ ...note, fields }],
    entries: [{ ...note, id: "site-note", label: "Note", html: '<div data-component="note"></div>' }],
  };
  t.mock.method(globalThis, "fetch", async () => Response.json(custom));
  const result = await loadCatalog(origin + "/editor/catalogue.json");
  assert.deepEqual(result, custom);
  assert.doesNotThrow(() => validateChanges(result.components[0], {}, { "data-prop-tone": "neutre" }));
  fields[0].attribute = "onclick";
  assert.throws(() => validateCatalog(custom));
});

test("fragments du cours, UUID des paires, espaces insécables et balisage actif", () => {
  const dom = new JSDOM();
  const previous = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    assert.equal(validateCatalog(catalog).entries.length, 19);
    const choices = catalogChoices(catalog);
    assert.equal(choices.length, 14);
    assert.deepEqual(choices.find(c => c.id === "group-artefact").variants.map(v => v.label),
      ["Word", "Excel", "PowerPoint", "Document PDF"]);
    const reduced = structuredClone(catalog);
    reduced.entries = reduced.entries.filter(item => item.id !== "med-grid-triple");
    reduced.entries.find(item => item.id === "med-artefact").html = "";
    const subset = catalogChoices(reduced);
    assert.equal(subset.find(c => c.id === "group-grid").variants.length, 3);
    assert.throws(() => prepare(subset.find(c => c.id === "group-artefact").variants[0].entry));

    for (const item of catalog.entries) assert.ok(buildFragment(item, component(item.name)));
    const modal = () => JSDOM.fragment(prepare(entry("med-modal")).html);
    const pair = [...modal().querySelectorAll("[data-prop-modalid]")];
    assert.equal(pair[0].dataset.propModalid, pair[1].dataset.propModalid);
    assert.notEqual(pair[0].dataset.propModalid, modal().firstElementChild.dataset.propModalid);
    assert.match(prepare(entry("med-h5p")).html, /&nbsp;/);
    const grid = entry("med-grid-left");
    for (const html of ["<script></script>", '<img onerror="x()">', '<a href="java&#10;script:x()">test</a>'])
      assert.throws(() => prepare({ ...grid, html: html + grid.html }));
    assert.throws(() => prepare({ ...grid, html: "<p>test</p>" }), /attendu/);
  } finally {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
    dom.window.close();
  }
});
