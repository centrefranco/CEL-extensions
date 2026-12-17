const frame = "M3 4h18v16H3Z";
const page = "M5 2h9l5 5v15H5ZM14 2v5h5";
const paths = {
  plus: "M12 5v14M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  star: "M12 2l3 6.7 7 .9-5.2 5 1.4 7.1L12 18l-6.2 3.7 1.4-7.1-5.2-5 7-.9Z",
  options: "M4 6h4m4 0h8M8 4h4v4H8ZM4 17h10m4 0h2M14 15h4v4h-4Z",
  folder: "M2 19V5h7l2 2h10v12ZM2 10h19",
  theme: "M12 2a10 10 0 1 0 0 20c2 0 2.6-1.5 1.5-3a2.5 2.5 0 0 1 2-4h2A4.5 4.5 0 0 0 22 10C22 5.5 17 2 12 2ZM7 10h.4M10 6.5h.4M15 7h.4M18 10.5h.4",
  check: "M4 12l5 5L20 6",
  parent: "M19 19h-9V5M4 11l6-6 6 6",
  up: "M12 20V4M5 11l7-7 7 7",
  down: "M12 4v16m-7-7 7 7 7-7",
  remove: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  external: "M14 4h6v6M20 4 9 15M10 5H4v15h15v-6",
  search: "M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
  next: "M9 5l7 7-7 7",
  more: "M5 11h.1m6.9 0h.1m6.9 0h.1",
  component: "M3 3h7v7H3ZM14 14h7v7h-7ZM3 14h7v7H3ZM17.5 2l4.5 4.5-4.5 4.5L13 6.5Z",
  "med-nbsp": "M3 8v8h18V8M7 5v6m10-6v6",
  "med-artefact": page + "M8 11h8M8 15h8M8 19h4",
  "med-artefact-xlsx": page + "M8 11l8 8m0-8-8 8",
  "med-artefact-pptx": page + "M10 19v-8h3a2.5 2.5 0 0 1 0 5h-3",
  "med-artefact-pdf": page + "M8 18q8-14 4-10t5 8q-6-3-9 2Z",
  "med-boite": frame + "M7 9h10M7 13h6",
  "med-forum": "M2 3h14v10H8l-4 3v-3H2ZM20 8h2v10h-3v3l-4-3H9",
  "med-fullimg": frame + "M3 17l6-6 5 5 3-3 4 4M15 9h.2",
  "med-h5p": "M3 6h18v12H3ZM6 9v6m4-6v6m-4-3h4m4-3v6m0-6h2a2 2 0 0 1 0 4h-2",
  "med-ifram": frame + "M9 9l-3 3 3 3m6-6 3 3-3 3",
  "med-jwplayer": frame + "M10 8v8l6-4Z",
  "med-medialink": "M10 5H3v15h16v-7M14 3h7v7M21 3l-9 9M3 17l5-5 6 6",
  "med-mediaimage-image": "M2 5h10v14H2ZM2 15l4-5 6 7M16 7h6m-6 5h5m-5 5h6",
  "med-mediaimage-video": "M3 6v12l9-6ZM16 7h6m-6 5h5m-5 5h6",
  "med-modal": "M3 17V4h14v2M7 9h14v12H7ZM7 13h14",
  "med-grid-left": frame + "M9 4v16",
  "med-grid-right": frame + "M15 4v16",
  "med-grid-equal": frame + "M12 4v16",
  "med-grid-triple": frame + "M9 4v16m6-16v16",
  "med-storyline": "M2 3h20v14H2ZM9 7v6l6-3ZM12 17v4m-4 0h8",
  "med-tableau": frame + "M3 9h18M3 14h18M9 4v16M15 4v16",
};
const aliases = { "med-boite-sans-creator": "med-boite", "med-grid": "med-grid-equal",
  "med-modalbox": "med-modal", "med-modalbtn": "med-modal", "med-mediaimage": "med-mediaimage-image" };

export function icon(entry) {
  const key = typeof entry === "string" ? entry : entry.type + "-" + entry.name;
  const name = Object.hasOwn(paths, entry.id) ? entry.id : aliases[key] || key;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", Object.hasOwn(paths, name) ? paths[name] : paths.component);
  svg.append(path);
  return svg;
}
