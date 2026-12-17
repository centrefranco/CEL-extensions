import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";
import { actionPlan, capabilities, editableZone, runAction, setCatalog } from "../src/actions.mjs";

const catalog = JSON.parse(await readFile(new URL("fixtures/catalogue.json", import.meta.url)));
const html = id => catalog.entries.find(entry => entry.id === id).html;
const grid = html("med-grid-left");

function setup(t, content) {
  const dom = new JSDOM(`<body class="mceNonEditable"><div data-component="trame" class="mceNonEditable">
    <div class="mceEditable" data-slot="contenu">${content}</div></div></body>`);
  t.after(() => dom.window.close());
  const { document } = dom.window;
  const editor = {
    getBody: () => document.body, getDoc: () => document,
    schema: { getBlockElements: () => ({div: true, p: true}) },
    selection: { select() {}, setCursorLocation() {} },
  };
  setCatalog(editor, catalog);
  return {editor, document, slot: document.querySelector("[data-slot]")};
}

test("protection de la structure, des identifiants et des éléments Creator+", t => {
  const {editor, document, slot} = setup(t, grid);
  const root = document.querySelector("[data-component]");
  assert.equal(capabilities(editor, root).remove, false);
  const node = slot.firstElementChild;
  node.querySelector("[data-slot]").innerHTML = '<div class="d2l-practice"><p>Exercice</p></div>';
  assert.equal(editableZone(editor, node.querySelector("p")), null);
  slot.dataset.slot = "mediaid";
  assert.equal(editableZone(editor, slot), null);
  assert.equal(capabilities(editor, node).remove, false);
});

test("les flèches de déplacement respectent les limites du slot", t => {
  const {editor, slot} = setup(t, grid + grid);
  const first = capabilities(editor, slot.firstElementChild);
  const last = capabilities(editor, slot.lastElementChild);
  assert.ok(first.down && !first.up);
  assert.ok(last.up && !last.down);
});

test("déplacer une grille conserve les nœuds enfants", t => {
  const {editor, slot} = setup(t, grid + "<p>Suite</p>");
  const node = slot.firstElementChild;
  const column = node.querySelector("[data-slot]");
  runAction(editor, actionPlan(editor, node), node, "down")();
  assert.equal(slot.lastElementChild.querySelector("[data-slot]"), column);
  runAction(editor, actionPlan(editor, node), node, "up")();
  assert.equal(slot.firstElementChild, node);
});

test("une modale séparée de son bouton reste intacte", t => {
  const {editor, slot} = setup(t, html("med-modal").replaceAll('data-prop-modalid=""', 'data-prop-modalid="id"'));
  const [button, box] = slot.querySelectorAll("[data-prop-modalid]");
  assert.ok(capabilities(editor, box).remove);
  button.after("Un autre contenu");
  for (const node of [button, box]) {
    const caps = capabilities(editor, node);
    assert.ok(!caps.remove && !caps.up && !caps.down);
  }
});
