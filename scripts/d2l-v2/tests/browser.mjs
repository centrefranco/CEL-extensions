import assert from "node:assert/strict";
import { readFile, mkdir } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { chromium } from "playwright";

const base = "https://cforp.desire2learn.com";
const course = "/content/enforced/253752-EAE4C-07-27-test/";
const pageURL = base + "/d2l/le/lessons/253752/edit";
const fixtures = resolve("tests/fixtures");
const catalog = JSON.parse(await readFile(resolve(fixtures, "catalogue.json")));
const extension = resolve("../../mes-outils/dist/chrome");
await readFile(resolve(extension, "manifest.json"));
await mkdir(".artifacts", { recursive: true });
const context = await chromium.launchPersistentContext("", {
  headless: true, executablePath: process.env.CHROMIUM_PATH || chromium.executablePath(),
  viewport: { width: 1120, height: 850 }, ignoreDefaultArgs: ["--disable-extensions"],
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "--lang=en-US"],
});
context.setDefaultTimeout(6000);
const errors = [];
context.on("weberror", event => { errors.push(event.error().message); console.error(event.error()); });
context.on("console", message => {
  if (message.text().includes("Composants CEL")) console.log(message.text());
});
let denyFiles = false, missing = false;
let page;
const bar = () => page.locator('[data-cel-editor-id="page"]');
const button = selector => bar().locator(selector);
const screenshot = name => page.screenshot({ caret: "initial", path: ".artifacts/" + name + ".png" });
const contents = () => page.evaluate(() => tinymce.get("page").getContent());
const close = () => button("dialog .close").click();
const undo = () => page.evaluate(() => tinymce.get("page").undoManager.undo() !== null);
const redo = () => page.evaluate(() => tinymce.get("page").undoManager.redo() !== null);

async function focus(selector = '[data-slot="contenu"] > p', offset = 0) {
  await page.evaluate(({selector,offset}) => {
    const e = tinymce.get("page");
    const p = e.getBody().querySelector(selector);
    if (!p) throw new Error("Cible absente " + selector);
    e.focus();
    e.selection.setCursorLocation(p.firstChild || p, offset);
    e.nodeChanged();
  }, {selector,offset});
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}

async function choose(id) {
  await button(".add").click();
  const family = id.startsWith("med-grid-") ? "grid" : id.startsWith("med-mediaimage-") ? "mediaimage" :
    id.startsWith("med-artefact") ? "artefact" : null;
  if (family) await button('[data-entry="group-' + family + '"]').click();
  await button(`[data-entry="${id}"]`).click();
  if (await button("dialog[open] [type=submit]").count()) await button("dialog [type=submit]").click();
  assert.equal(await button("dialog[open]").count(), 0, id);
}

try {
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent("serviceworker");
  const id = new URL(worker.url()).hostname;
  const settings = await context.newPage();
  await settings.goto("chrome://extensions/?id=" + id);
  const toggle = settings.locator("#allow-user-scripts cr-toggle");
  if (!await toggle.evaluate(node => node.checked)) await toggle.click();
  await settings.evaluate(id => chrome.developerPrivate.addHostPermission(id, "https://cforp.desire2learn.com/*"), id);
  const options = await context.newPage();
  await options.goto("chrome-extension://" + id + "/options.html");
  await options.getByText("Options avancées", {exact:true}).click();
  await options.locator("#script-file").setInputFiles(resolve("dist/composants-cel.user.js"));
  await options.locator("#prepare-local").click();
  await options.locator("#preview-page-context").waitFor();
  await options.locator("#confirm-install").click();
  await options.locator(".module-card").waitFor();
  console.log("OK · Import local du livrable dans Mes outils");

  // Aucune requête HTTP n’est transmise à l’instance réelle.
  await context.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base || route.request().method() !== "GET") return route.abort();
    const path = url.pathname;
    if (path === "/d2l/api/lp/versions/") return route.fulfill({json:{LatestVersion:"1.50"}});
    if (path === "/d2l/api/lp/1.50/courses/253752") return route.fulfill({json:{Path:course}});
    if (path === "/d2l/api/lp/1.50/253752/managefiles/") {
      if (denyFiles) return route.fulfill({status:403});
      if (url.searchParams.get("path") !== "shared-content") return route.fulfill({status:404});
      const names = ["locales.html","cours.html","module1.html","module2.html","module3.html","module4.html","module5.html","shared-content.css"];
      return route.fulfill({json:{Objects:names.map(Name => ({Name, FileSystemObjectType:2})), Next:null}});
    }
    if (path === course + "editor/catalogue.json") return route.fulfill(missing ? {status:404} : {json:catalog});
    if (path === "/d2l/api/lp/1.50/courses/456") return route.fulfill({json:{Path:"/content/second/"}});
    if (path === "/content/second/editor/catalogue.json")
      return route.fulfill({json:{...catalog,entries:catalog.entries.slice(0,1)}});
    if (path.endsWith("newedit_file.d2l")) return route.fulfill({contentType:"text/html",body:"Édition du fichier"});
    const tiny = path.startsWith("/tinymce/");
    const folder = tiny ? resolve("node_modules/tinymce") : fixtures;
    const file = resolve(folder, tiny ? path.slice(9) : path.startsWith("/d2l/le/") ? "demo.html" : path.slice(1));
    const types = {".js":"text/javascript",".mjs":"text/javascript",".html":"text/html",".css":"text/css",".svg":"image/svg+xml"};
    if (!file.startsWith(folder + sep) || !types[extname(file)]) return route.abort();
    try {
      await route.fulfill({ contentType:types[extname(file)], body:await readFile(file),
        headers:{"content-security-policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"} });
    } catch { await route.fulfill({status:404}); }
  });

  page = await context.newPage();
  await page.goto(pageURL + "?delay");
  await button(".add:enabled").waitFor();
  await focus();
  const initial = await contents();
  await button(".files").click();
  await button("a[data-file]").first().waitFor();
  assert.equal(await button("a[data-file]").count(), 7);
  assert.equal(await button("a[data-file]").first().getAttribute("data-file"), "module2.html");
  assert.equal(await button("dialog input, dialog .copy, dialog a:not([data-file])").count(), 0);
  await screenshot("fichiers");
  const [tab] = await Promise.all([context.waitForEvent("page"), button('[data-file="module1.html"]').click()]);
  await tab.waitForLoadState();
  assert.equal(tab.url(), base + "/d2l/lp/manageFiles/admin/newedit_file.d2l?fid=%252Fcontent%252Fenforced%252F253752-EAE4C-07-27-test%252Fshared-content%252Fmodule1.html&pfldid=%252Fcontent%252Fenforced%252F253752-EAE4C-07-27-test%252Fshared-content%252F&ou=253752&g=0");
  await tab.close();
  assert.equal(await contents(), initial);
  await close();
  console.log("OK · 7 banques, lien exact, ouverture dans un onglet séparé et brouillon intact");

  await focus();
  await button(".add").click();
  assert.equal(await button("[data-entry]").count(), 14);
  await screenshot("catalogue");
  await button("input[type=search]").fill("boite");
  await button(".favorite-toggle:visible").click();
  await button("input[type=search]").press("Enter");
  assert.match(await contents(), /boite-sans-creator/);
  await undo();
  assert.equal(await contents(), initial);
  await redo();
  assert.match(await contents(), /boite-sans-creator/);
  await undo();
  console.log("OK · Recherche sans accent, favori, insertion, annulation et rétablissement");
  for (const entry of catalog.entries) {
    await focus();
    await choose(entry.id);
    const html = await contents();
    assert.ok(html.includes('data-component="' + entry.name + '"'), entry.id + " " + await button(".status").innerText());
    assert.ok(html.includes("Paragraphe initial") && html.includes("Paragraphe final"));
    assert.doesNotMatch(html, /data-cel-components-toolbar|<dialog/);
    await undo();
    assert.equal(await contents(), initial, "Annulation de " + entry.id);
  }
  console.log("OK · Insertion des " + catalog.entries.length + " variantes dans un slot de trame");

  for (const format of ["xlsx","pptx"]) {
    await focus();
    await choose("med-artefact-" + format);
    assert.ok((await contents()).includes('data-prop-type="' + format + '"'));
    await undo();
    assert.equal(await contents(), initial);
  }
  await focus();
  await button(".add").click();
  await button('[data-entry="group-grid"]').click();
  await screenshot("colonnes");
  await button('[data-entry="med-grid-left"]').click();
  const column = '[data-slot="column1"] p';
  await focus(column);
  await button(".edit").click();
  await screenshot("options");
  await button('.layouts input[value="right"]').check();
  await button("dialog [type=submit]").click();
  assert.match(await contents(), /data-prop-type="right"/);
  await focus(column);
  await screenshot("actions");
  await focus();
  await choose("med-grid-equal");
  assert.equal((await contents()).match(/data-component="grid"/g).length, 2);
  await focus(column);
  await button(".edit").click();
  await button('dialog [data-action="down"]').click();
  assert.ok((await contents()).indexOf('type="equal"') < (await contents()).indexOf('type="right"'));
  await focus('[data-component="grid"] + [data-component="grid"] ' + column);
  await button(".edit").click();
  await button('dialog [data-action="up"]').click();
  assert.ok((await contents()).indexOf('type="right"') < (await contents()).indexOf('type="equal"'));
  await focus(column);
  await button(".edit").click();
  await button('dialog [data-action="remove"]').click();
  await button("dialog .danger").click();
  assert.equal((await contents()).match(/data-component="grid"/g).length, 1);
  await undo();
  assert.equal((await contents()).match(/data-component="grid"/g).length, 2);
  console.log("OK · Options visuelles, déplacement et suppression de grille");

  await focus(column);
  await choose("med-boite");
  await focus('[data-slot="default"] p');
  await button(".context .parent").click();
  await button("dialog .layouts").waitFor();
  assert.equal(await button("dialog .target").count(), 0);
  await close();

  await page.reload();
  await button(".favorite").waitFor();
  await focus();
  await choose("med-modal");
  await focus('[data-component="modalbox"] [data-slot="contenu"] p');
  await button(".edit").click();
  await button('dialog [data-action="remove"]').click();
  await button("dialog .danger").click();
  assert.doesNotMatch(await contents(), /data-prop-modalid/);
  await undo();
  const ids = [...(await contents()).matchAll(/data-prop-modalid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  await undo();
  assert.equal(await contents(), initial);
  console.log("OK · Parent, favoris persistants et paires de modales");

  await focus();
  await page.evaluate(() => {
    const e = tinymce.get("page");
    const p = e.getBody().querySelector("p");
    const range = e.getDoc().createRange();
    range.selectNodeContents(p);
    e.selection.setRng(range, false);
  });
  await button(".favorite").click();
  const selected = await contents();
  assert.ok(selected.includes("Paragraphe initial") && selected.indexOf("boite-sans-creator") < selected.indexOf("Paragraphe initial"));
  await undo();
  assert.equal(await contents(), initial);
  await focus();
  await button(".add").click();
  await button('[data-entry="group-mediaimage"]').click();
  await button('[data-entry="med-mediaimage-video"]').click();
  await page.evaluate(() => tinymce.get("page").getBody().querySelector("p").textContent = "Texte récent");
  await button("dialog [type=submit]").click();
  assert.equal(await page.evaluate(() => tinymce.get("page").getBody().querySelector("p").textContent), "Texte récent");
  assert.doesNotMatch(await contents(), /data-component="mediaimage"/);
  console.log("OK · Sélection à rebours conservée et formulaire périmé bloqué");

  await page.setViewportSize({width:320,height:650});
  await button(".add").click();
  await screenshot("mobile");
  assert.ok(await button("dialog").evaluate(el => el.getBoundingClientRect().right <= 320 && el.scrollWidth <= el.clientWidth + 1));
  await close();
  await page.setViewportSize({width:1120,height:850});
  denyFiles = true;
  await button(".files").click();
  await button("dialog .retry").waitFor();
  assert.match(await button("dialog .error").textContent(), /403/);
  denyFiles = false;
  await button("dialog .retry").click();
  await button("a[data-file]").first().waitFor();
  await close();
  missing = true;
  await page.reload();
  await button(".status .retry").waitFor();
  await button(".files").click();
  await button("a[data-file]").first().waitFor();
  await close();
  missing = false;
  await button(".status .retry").click();
  await button(".add:enabled").waitFor();
  console.log("OK · Affichage à 320 px et reprise indépendante après 403 et 404");

  await page.evaluate(favorites => localStorage.setItem("cel:components:favorites:v1", JSON.stringify(favorites)),
    catalog.entries.map(entry => JSON.stringify([entry.type, entry.name, entry.id])));
  await page.setViewportSize({width: 780, height: 720});
  await page.reload();
  await button(".more").waitFor();
  assert.ok((await button(".bar").boundingBox()).height < 42);
  await screenshot("favoris");
  await button(".more").click();
  assert.equal(await button("dialog [data-entry]").count(), 19);
  await close();
  await page.setViewportSize({width:320,height:640});
  assert.ok((await button(".bar").boundingBox()).height < 42);
  await button(".more").click();
  await button('[data-entry="med-grid-left"]').waitFor();
  await close();
  await page.evaluate(() => localStorage.removeItem("cel:components:favorites:v1"));
  await page.setViewportSize({width:1120,height:850});
  console.log("OK · Les favoris restent sur une seule ligne, même à 320 px");
  // Clics réels sur des blocs déjà présents loin du début d’une zone éditable.
  const fragment = id => catalog.entries.find(item => item.id === id).html;
  const filler = "<p>Ligne de texte</p>".repeat(45);
  await page.evaluate(html => {
    const e = tinymce.get("page");
    e.resetContent('<div class="mceNonEditable" data-component="trame"><div class="mceEditable" data-slot="contenu">' +
      html + '</div></div>');
  }, filler + fragment("med-boite") + filler + fragment("med-grid-equal") +
    '<div class="d2l-element mceNonEditable"><p>Creator+</p></div>' + filler);
  const original = await contents();
  const area = page.frameLocator("#page_ifr");
  const scroll = () => page.evaluate(() => tinymce.get("page").getWin().scrollY);
  async function clickFrame(selector) {
    const block = area.locator(selector).first();
    await block.evaluate(node => node.scrollIntoView({block:"center"}));
    const y = await scroll();
    assert.ok(y > 500);
    await block.click({position:{x:4,y:4}});
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    assert.equal(await scroll(), y, "Défilement après clic sur " + selector);
    assert.ok(await page.evaluate(selector => {
      const e = tinymce.get("page");
      return e.hasFocus() && e.selection.getNode() === e.getBody().querySelector(selector);
    }, selector), "Sélection du bloc " + selector);
    return y;
  }
  await clickFrame('[data-component="boite-sans-creator"]');
  await button(".context .options").waitFor();
  await clickFrame(".d2l-element");
  await page.locator('button[data-mce-name="fullscreen"]').click();
  await page.locator("[data-cel-editor-id=page][data-fullscreen]").waitFor();
  const y = await clickFrame('[data-component="grid"]');
  await button(".context .options").click();
  await button('.layouts input[value="right"]').check();
  await button("dialog [type=submit]").click();
  assert.equal(await scroll(), y, "Modification du bloc sélectionné");
  await area.locator('[data-slot="column2"] p').first().click();
  await page.keyboard.type("XYZ");
  assert.ok(await area.locator('[data-slot="column2"] p').first().evaluate(p => p.textContent.includes("XYZ")));
  assert.equal(await scroll(), y, "Saisie dans la colonne");
  await undo();
  await undo();
  assert.equal(await contents(), original);
  console.log("OK · Clic sur un cadre sans saut, sélection, options et saisie en plein écran");

  // TinyMCE traite les blocs non modifiables avec ses propres événements de souris.
  const box = area.locator('[data-component="boite-sans-creator"]').first();
  const painted = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  async function dragBlock(mode) {
    const text = mode === "paragraphes";
    const gap = mode === "intervalle";
    const marker = gap ? '<div class="mceNonEditable d2l-element">Repère</div>' : "<p>Repère</p>";
    const destination = text ? "<p>Suite</p>" : fragment("med-grid-equal");
    await page.evaluate(html => tinymce.get("page").resetContent(
      '<div class="mceNonEditable" data-component="trame"><div class="mceEditable" data-slot="contenu">' +
      html + '</div></div>'), filler + fragment("med-boite") + marker + destination + filler);
    const before = await contents();
    await box.evaluate(node => node.scrollIntoView({block:"center"}));
    const start = await box.boundingBox();
    const initialTop = await scroll();
    await page.mouse.move(start.x+5, start.y+5);
    await page.mouse.down();
    await page.mouse.move(start.x+25, start.y+5);
    if (text) {
      // Simuler la reprise du focus par D2L après un dépôt pourtant bien placé.
      await page.evaluate(() => {
        const e = tinymce.get("page");
        e.getWin().scrollBy(0, 75);
        e.once("dragend", () => requestAnimationFrame(() => e.getWin().scrollTo(0, 0)));
      });
    }
    const top = await scroll();
    assert.ok(top > 500);
    if (text) assert.ok(top > initialTop);
    const target = text ? area.getByText("Suite", {exact:true}) : area.locator('[data-component="grid"]');
    const end = await target.first().boundingBox();
    await page.mouse.move(end.x+5, end.y+(gap || text ? -5 : 5), {steps:8});
    await painted();
    await page.mouse.up();
    await painted();
    assert.equal(await scroll(), top, "Défilement après dépôt · " + mode);
    assert.equal(await box.evaluate(node => node.previousElementSibling?.textContent), "Repère");
    assert.equal(await box.evaluate(node => node.nextElementSibling?.dataset.component ||
      node.nextElementSibling?.textContent), text ? "Suite" : "grid");
    assert.equal(await area.locator('[data-component="boite-sans-creator"]').count(), 1);
    await undo();
    assert.equal(await contents(), before, "Annuler le déplacement en une fois");
  }
  await dragBlock("cadre");
  await page.locator('button[data-mce-name="fullscreen"]').click();
  await page.locator("[data-cel-editor-id=page]:not([data-fullscreen])").waitFor();
  await dragBlock("intervalle");
  await dragBlock("paragraphes");
  console.log("OK · Glisser-déposer sur un cadre, entre deux blocs ou deux paragraphes et annulation");

  await page.goto(pageURL + "?two&body");
  await button(".add:enabled").waitFor();
  await focus();
  const beforeFull = await contents();
  const fs = page.locator(".tox-tinymce").first().locator('button[data-mce-name="fullscreen"]');
  await fs.click();
  await page.locator(".tox-tinymce.tox-fullscreen > [data-cel-editor-id=page][data-fullscreen] .add:enabled").waitFor();
  assert.equal(await page.locator('[data-cel-editor-id="autre"]').isVisible(), false);
  await choose("med-grid-left");
  assert.match(await contents(), /data-component="grid"/);
  await focus(column);
  await button(".context .options").waitFor();
  assert.deepEqual(await button(".context [data-action]").evaluateAll(nodes => nodes.map(n => n.dataset.action)), ["up","down","remove"]);
  await screenshot("plein-ecran");
  await focus(column);
  await button(".edit").click();
  await button('.layouts input[value="right"]').check();
  await button("dialog [type=submit]").click();
  assert.match(await contents(), /data-prop-type="right"/);
  await button(".files").click();
  await button("a[data-file]").first().waitFor();
  await close();
  await focus();
  await choose("med-boite");
  assert.match(await contents(), /boite-sans-creator/);
  await fs.click();
  await page.locator("[data-cel-editor-id=page]:not([data-fullscreen]) .add").waitFor();
  await page.locator('[data-cel-editor-id="autre"] .add').waitFor();
  assert.equal(await bar().count(), 1);
  await undo();
  assert.doesNotMatch(await contents(), /boite-sans-creator/);
  await undo();
  assert.match(await contents(), /data-prop-type="left"/);
  await undo();
  assert.equal(await contents(), beforeFull);
  console.log("OK · Plein écran, insertion à la sélection, options, banques et annulation après retour");

  await page.locator('[data-cel-editor-id="autre"] .add:enabled').waitFor();
  await button(".add:enabled").waitFor();
  await focus();
  await choose("med-boite");
  await page.evaluate(() => {
    const e = tinymce.get("page");
    const html = e.getContent();
    e.setContent(html);
  });
  assert.match(await contents(), /boite-sans-creator/);
  assert.doesNotMatch(await page.evaluate(() => tinymce.get("autre").getContent()), /boite-sans-creator/);
  await page.evaluate(() => tinymce.get("page").mode.set("readonly"));
  await bar().waitFor({state:"detached"});
  await page.evaluate(() => tinymce.get("page").mode.set("design"));
  await button(".add:enabled").waitFor();
  await page.evaluate(() => history.pushState({}, "", "/d2l/le/content/456/EditFile"));
  await page.waitForFunction(() => document.querySelector('[data-cel-editor-id="page"]')?.shadowRoot.querySelector(".add:enabled") && performance.getEntriesByType("resource").some(e => e.name.endsWith("/second/editor/catalogue.json")));
  await button(".add:enabled").click();
  assert.equal(await button("[data-entry]").count(), 1);
  for (const param of ["legacy", "bank"]) {
    await page.goto(pageURL + "?" + param);
    await page.waitForFunction(() => tinymce.get("page")?.initialized && window.__celComponentsV2);
    await page.waitForTimeout(550);
    assert.equal(await bar().count(), 0);
  }
  console.log("OK · Deux éditeurs, lecture seule, changement de cours et absence de commandes dans les banques et les anciens cours");

  await page.evaluate(() => localStorage.setItem("cel:components:theme:v1", JSON.stringify("cahier")));
  await page.goto(pageURL + "?two&body");
  await page.locator('[data-cel-editor-id="autre"] .theme').waitFor();
  const selectTheme = async id => {
    await button(".theme").click();
    await button(`[data-theme="${id}"]`).click();
    await button("dialog").waitFor({state:"hidden"});
  };
  const sheets = () => page.evaluate(() => tinymce.get().map(e => e.getDoc().adoptedStyleSheets.length));
  const styles = ["grand","contraste","parcours","dossiers","manuscrit","atelier","plan","nuit"];
  assert.equal(await button(".bar").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(237, 237, 237)");
  await button(".theme").click();
  assert.deepEqual(await button("[data-theme]").evaluateAll(nodes => nodes.map(n => n.dataset.theme)), ["default", ...styles]);
  assert.equal(await button("[data-theme][aria-pressed=true]").getAttribute("data-theme"), "default");
  await screenshot("themes");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await button("dialog").waitFor({state:"hidden"});
  assert.match(await button(".theme").getAttribute("title"), /Grands caractères/);
  await button(".theme").press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Space");
  await button("dialog").waitFor({state:"hidden"});
  assert.match(await button(".theme").getAttribute("title"), /Contraste élevé/);
  await selectTheme("default");
  assert.deepEqual(await sheets(), [0,0]);
  await page.evaluate(() => {
    const e = tinymce.get("page");
    e.resetContent('<div data-component="mediaimage" class="mceNonEditable">' +
      '<div data-slot="champ-inconnu" class="mceEditable"><p>Texte</p></div></div>');
    e.dom.addStyle('[data-component="mediaimage"] {--cel-editor-component-name:"Média";' +
      '--cel-editor-media-position:"droite";--cel-editor-media-size:"2/3"}');
  });
  const beforeThemes = await contents();
  const designs = new Set();
  for (const id of styles) {
    await selectTheme(id);
    assert.deepEqual(await sheets(), [1,1]);
    assert.equal(await contents(), beforeThemes);
    const state = await page.evaluate(() => {
      const e = tinymce.get("page");
      const block = e.getBody().querySelector("[data-component]");
      const style = e.getWin().getComputedStyle(block);
      const label = node => e.getWin().getComputedStyle(node, "::before").content;
      const text = e.getWin().getComputedStyle(block.querySelector("p"));
      const title = e.getWin().getComputedStyle(block, "::before");
      return {dirty:e.isDirty(), undo:e.undoManager.hasUndo(), title:label(block), field:label(block.firstElementChild),
        size:parseFloat(text.fontSize), labelSize:parseFloat(title.fontSize), color:text.color, paper:text.backgroundColor,
        design:[style.borderLeft, style.background, style.boxShadow, title.font, title.background].join(" ")};
    });
    assert.match(state.title, /Média.*droite.*2\/3/);
    assert.match(state.field, /champ-inconnu/);
    if (id === "plan") assert.doesNotMatch(state.title, /counter\(|\d+\s*\/\s*Média/);
    if (id === "parcours") assert.doesNotMatch(state.field, /↳/);
    if (id === "manuscrit") assert.ok(await area.locator("[data-component]").evaluate(el =>
      parseFloat(getComputedStyle(el).borderLeftWidth) > 0 &&
      getComputedStyle(el, "::before").backgroundColor !== getComputedStyle(el).backgroundColor));
    assert.ok(!state.dirty && !state.undo);
    if (id === "grand" || id === "contraste") {
      assert.ok(state.size >= (id === "grand" ? 24 : 20) && state.labelSize >= 18);
      assert.ok((await button(".theme").boundingBox()).height >= 40);
      assert.deepEqual([state.color,state.paper], id === "grand" ?
        ["rgb(0, 0, 0)","rgb(255, 255, 255)"] : ["rgb(255, 255, 255)","rgb(0, 0, 0)"]);
    }
    designs.add(state.design);
  }
  assert.equal(designs.size, styles.length);
  await page.reload();
  await button(".add:enabled").waitFor();
  await page.locator('[data-cel-editor-id="autre"] .theme').waitFor();
  assert.deepEqual(await sheets(), [1,1]);
  assert.match(await button(".theme").getAttribute("title"), /Nuit/);
  await page.evaluate(() => tinymce.get("page").mode.set("readonly"));
  await bar().waitFor({state:"detached"});
  assert.equal(await page.evaluate(() => tinymce.get("page").getDoc().adoptedStyleSheets.length), 0);
  await page.evaluate(() => tinymce.get("page").mode.set("design"));
  await button(".add:enabled").waitFor();
  await fs.click();
  await page.locator("[data-cel-editor-id=page][data-fullscreen]").waitFor();
  const beforeDocument = await contents();
  const inline = '<div data-component="trame" class="mceNonEditable"><div data-slot="contenu" class="mceEditable">' +
    '<p>Avant le document ' + fragment("med-artefact") + ' après le document.</p></div></div>';
  await page.evaluate(html => tinymce.get("page").resetContent(html), inline);
  const beforeInline = await contents();
  for (const id of ["grand","dossiers","atelier"]) {
    await selectTheme(id);
    for (const width of [1120,320]) {
      await page.setViewportSize({width,height:850});
      await page.waitForFunction(w => Math.abs(tinymce.get("page").getWin().innerWidth - w) < 20, width);
      assert.ok(await area.locator('[data-slot="contenu"]').evaluate(slot => {
        const p = slot.querySelector("p");
        const block = p.querySelector('[data-component="artefact"]');
        const fields = [...block.children];
        const css = getComputedStyle(slot);
        const available = slot.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
        return Math.abs(p.offsetWidth - available) < 2 && slot.scrollWidth <= slot.clientWidth + 1 &&
          fields.length === 3 && block.getClientRects().length > 1 &&
          [block, ...fields].every(node => getComputedStyle(node).display === "inline");
      }), id + " · Texte pleine largeur et champs dans le fil de la phrase à " + width);
    }
    await page.setViewportSize({width:1120,height:850});
    await page.waitForFunction(() => tinymce.get("page").getWin().innerWidth > 1100);
    assert.equal(await contents(), beforeInline);
    for (const field of ["titreartefact","gsuitelink","o365link"]) {
      const slot = area.locator(`[data-slot="${field}"]`);
      await slot.click();
      await page.keyboard.type("XYZ");
      assert.match(await slot.textContent(), /XYZ/);
      await undo();
      assert.equal(await contents(), beforeInline);
    }
  }
  await page.evaluate(html => tinymce.get("page").resetContent(html), beforeDocument);
  console.log("OK · Grands caractères, Dossiers et Atelier, édition des composants dans le fil du texte");
  await selectTheme("atelier");
  await focus();
  await choose("med-grid-equal");
  await focus(column);
  await page.keyboard.type("ABC");
  assert.match(await contents(), /ABC/);
  await selectTheme("default");
  assert.deepEqual(await sheets(), [0,0]);
  await undo();
  assert.doesNotMatch(await contents(), /ABC/);
  await fs.click();
  await page.setViewportSize({width:320,height:650});
  for (const id of [...styles,"default"]) {
    await selectTheme(id);
    assert.ok(await button(".bar").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await area.locator("body").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    if (id === "grand" || id === "contraste") {
      await button(".theme").click();
      assert.ok(await button(".themes").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      await page.keyboard.press("Escape");
    }
  }
  console.log("OK · Thèmes, libellés, persistance, plein écran, édition, historique, lecture seule et affichage mobile");

  assert.deepEqual(errors, []);
} catch (error) {
  if (page) {
    await screenshot("echec");
    console.error(await bar().evaluate(el => el.shadowRoot.querySelector(".status").textContent).catch(() => "Barre absente"));
  }
  throw error;
} finally {
  await context.close();
}
