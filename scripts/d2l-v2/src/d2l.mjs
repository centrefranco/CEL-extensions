const retryAfter = new Map();

export async function readJson(url, signal) {
  const origin = new URL(url).origin;
  if (globalThis.location && origin !== location.origin)
    throw new Error("Le fichier doit se trouver sur le site du cours.");
  const remaining = retryAfter.get(origin) - Date.now();
  if (remaining > 0) throw new Error(`Trop de requêtes. Réessayez dans ${Math.ceil(remaining / 1000)} s.`);
  const timeout = AbortSignal.timeout(10000);
  let response;
  try {
    response = await fetch(url, {
      credentials: "same-origin", mode: "same-origin", cache: "no-store", redirect: "manual",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error(timeout.aborted ? "Délai de réponse dépassé." : "Connexion à D2L impossible.");
  }
  if (response.status === 401 || response.type === "opaqueredirect" ||
      (response.ok && response.headers.get("content-type")?.includes("text/html")))
    throw new Error("Session à vérifier. Gardez votre brouillon et reconnectez-vous dans un autre onglet.");
  if (response.status === 429) {
    const wait = response.headers.get("Retry-After") || "30";
    retryAfter.set(origin, /^\d+$/.test(wait) ? Date.now() + Number(wait) * 1000 : Date.parse(wait));
    throw new Error("Trop de requêtes (429). Réessayez plus tard.");
  }
  if (response.status === 403) throw new Error("Consultation refusée par D2L (403).");
  if (response.status === 404) throw new Error("Fichier ou dossier introuvable (404).");
  if (!response.ok) throw new Error(`Erreur D2L (${response.status}).`);
  try { return await response.json(); }
  catch { throw new Error("Le fichier reçu n’est pas du JSON valide."); }
}

function validSegment(value) {
  return typeof value === "string" && value && value !== "." && value !== ".." &&
    !/[\\/\u0000-\u001f\u007f]|%(?:2[ef]|5c|25)/i.test(value);
}

function coursePath(path, decode = false) {
  if (typeof path !== "string" || !path.startsWith("/")) throw new Error("Racine du cours absente.");
  const parts = path.slice(1).replace(/\/+$/, "").split("/").map(part => {
    if (!decode) return part;
    try { return decodeURIComponent(part); } catch { return part; }
  });
  if (!parts.every(validSegment)) throw new Error("Racine du cours invalide.");
  return "/" + parts.join("/") + "/";
}

export async function resolveCourse(urls, signal) {
  const candidates = [];
  let origin = globalThis.location?.origin;
  for (const value of urls) {
    let url;
    try { url = new URL(value); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) continue;
    origin ||= url.origin;
    if (url.origin === origin) candidates.push(url);
  }
  const ids = new Set();
  for (const url of candidates) {
    const match = url.pathname.match(/^\/d2l\/le\/(?:content|lessons)\/(\d+)(?:\/|$)/i);
    if (match) ids.add(match[1]);
    if (/^\/d2l\//i.test(url.pathname))
      for (const id of url.searchParams.getAll("ou")) if (/^\d+$/.test(id)) ids.add(id);
  }
  if (ids.size > 1) throw new Error("Plusieurs cours détectés. Rouvrez la page du cours.");
  const [orgUnitId] = ids;
  if (orgUnitId) {
    const api = origin + "/d2l/api/lp/";
    const version = (await readJson(api + "versions/", signal))?.LatestVersion;
    if (!/^\d+\.\d+$/.test(version)) throw new Error("Version de l’API D2L indisponible.");
    const course = await readJson(`${api}${version}/courses/${orgUnitId}`, signal);
    const path = coursePath(course?.Path, true);
    return {
      origin, orgUnitId, path, version,
      catalogUrl: origin + path.split("/").map(encodeURIComponent).join("/") + "editor/catalogue.json",
    };
  }
  for (const url of candidates) {
    const root = url.pathname.match(/^\/content\/enforced\/[^/]+\//i)?.[0];
    if (!root && !/\/(?:editor\.css|loader\.js)$/i.test(url.pathname)) continue;
    const path = root || new URL(".", url).pathname;
    return { origin, path, catalogUrl: origin + path + "editor/catalogue.json", orgUnitId: null };
  }
  throw new Error("Impossible d’identifier le cours pour charger le catalogue.");
}

export function editUrl(course, file) {
  const parts = file.split("/");
  if (!/^\d+$/.test(course.orgUnitId) || !parts.every(validSegment) || !/\.html$/i.test(file))
    throw new Error("Cours ou fichier partagé invalide.");
  const name = parts.pop();
  const parent = coursePath(course.path) + ["shared-content", ...parts].join("/") + "/";
  // D2L attend deux passages d’encodage, dont celui de URLSearchParams.
  const query = new URLSearchParams({
    fid: encodeURIComponent(parent + name), pfldid: encodeURIComponent(parent),
    ou: course.orgUnitId, g: "0",
  });
  return course.origin + "/d2l/lp/manageFiles/admin/newedit_file.d2l?" + query;
}

export async function listFiles(course, signal) {
  const { origin, orgUnitId, version } = course;
  if (!orgUnitId) throw new Error("Ouvrez le cours dans D2L pour accéder aux fichiers partagés.");
  const [major, minor] = version.split(".").map(Number);
  if (major < 1 || major === 1 && minor < 49) throw new Error("Cette version de D2L ne propose pas la liste des fichiers.");
  const route = `/d2l/api/lp/${version}/${orgUnitId}/managefiles/`;
  const folders = new Set([""]);
  const seen = new Set();
  const files = new Set();
  for (const folder of folders) {
    const path = folder ? "shared-content/" + folder : "shared-content";
    let url = new URL(route, origin);
    url.searchParams.set("path", path);
    while (url) {
      if (url.origin !== origin || url.pathname !== route || url.searchParams.get("path") !== path ||
          url.searchParams.getAll("path").length !== 1 || url.username || url.password ||
          seen.has(url.href) || seen.size >= 100)
        throw new Error("Liste incomplète. Pagination D2L inattendue ou trop de dossiers.");
      seen.add(url.href);
      const page = await readJson(url.href, signal);
      if (!Array.isArray(page?.Objects)) throw new Error("Liste des fichiers D2L invalide.");
      for (const { Name: name, FileSystemObjectType: type } of page.Objects) {
        if (!validSegment(name)) continue;
        const relative = folder ? folder + "/" + name : name;
        if (type === 1) folders.add(relative);
        if (type === 2 && /\.html$/i.test(name)) files.add(relative);
      }
      try { url = page.Next ? new URL(page.Next, url) : null; }
      catch { throw new Error("Liste incomplète. Pagination D2L invalide."); }
    }
  }
  return [...files];
}

export function groupFiles(files, sources = []) {
  const labels = new Map([["cours.html", "Titre et cote"], ["locales.html", "Textes et langues"]]);
  const groups = ["Dans cette page", "Commun au cours", "Autres fichiers"].map(label => ({ label, files: [] }));
  const byName = new Intl.Collator("fr", { numeric: true, sensitivity: "base" });
  for (const name of new Set(files)) {
    const number = name.match(/^module(\d+)\.html$/i)?.[1];
    const label = labels.get(name) || (number ? "Module " + number : name);
    groups[sources.includes(name) ? 0 : labels.has(name) ? 1 : 2].files.push({ name, label });
  }
  for (const group of groups) group.files.sort((a, b) =>
    Number(/^module\d+\.html$/i.test(b.name)) - Number(/^module\d+\.html$/i.test(a.name)) ||
    byName.compare(a.name, b.name));
  return groups.filter(group => group.files.length);
}
