import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const { version } = JSON.parse(await readFile(new URL("./package.json", import.meta.url)));
const header = `// ==UserScript==
// @name Composants CEL v2
// @namespace cel
// @version ${version}
// @description Ajouter et modifier des composants Handlebars et ouvrir les fichiers partagés du cours D2L.
// @match https://cforp.desire2learn.com/*
// @grant none
// @run-at document-idle
// @inject-into page
// ==/UserScript==`;

const result = await build({
  absWorkingDir: root, entryPoints: ["src/main.mjs"], bundle: true, format: "iife",
  target: ["chrome138", "firefox140"], charset: "utf8", loader: { ".css": "text" },
  banner: { js: header }, write: false, legalComments: "none",
});
const [{ contents }] = result.outputFiles;
if (contents.length > 1_000_000) throw new Error("Le script dépasse la limite de Mes outils.");
await mkdir(new URL("./dist/", import.meta.url), { recursive: true });
await writeFile(new URL("./dist/composants-cel.user.js", import.meta.url), contents);
console.log(`Composants CEL v${version} · dist/composants-cel.user.js · ${contents.length} octets`);
