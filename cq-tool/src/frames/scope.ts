/** CourseBuilder expose le contenu à vérifier dans ce cadre uniquement. */
export function editorFrameOnly(url: string): boolean {
  try { return new URL(url).hostname === 'coursebuilder.centrefran.co'; }
  catch { return false; }
}

const MEDIA_FRAME_HOSTS = new Set(['lecentrefranco1.h5p.com', 'media.centrefran.co']);

export function isMediaFrameUrl(url: string): boolean {
  try { return MEDIA_FRAME_HOSTS.has(new URL(url).hostname); }
  catch { return false; }
}

/** Exclut aussi les descendants, même lorsqu'ils chargent un autre domaine. */
export function withoutMediaFrames<T extends { frameId: number; parentFrameId: number; url?: string }>(frames: T[], excludedSources: ReadonlySet<number> = new Set()): T[] {
  const byId = new Map(frames.map(frame => [frame.frameId, frame]));
  return frames.filter(frame => {
    let current: T | undefined = frame;
    const seen = new Set<number>();
    while (current && current.frameId > 0) {
      if (seen.has(current.frameId)) return false;
      seen.add(current.frameId);
      if (excludedSources.has(current.frameId) || isMediaFrameUrl(current.url ?? '')) return false;
      current = byId.get(current.parentFrameId);
    }
    return true;
  });
}

/** Le parent identifie le vrai élément, y compris pour les cadres d'une autre origine. */
export function readFrameSource(extensionId: string): Promise<string | null> {
  return new Promise(resolve => {
    const type = `web-audit-scope:${extensionId}`;
    const nonce = crypto.randomUUID();
    const finish = (source: string | null) => {
      clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      resolve(source);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.type === type && event.data.nonce === nonce
        && typeof event.data.src === 'string') finish(event.data.src);
    };
    const timeout = setTimeout(() => finish(null), 1000);
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type, nonce }, '*');
  });
}

/** Exécuté dans un cadre par scripting.executeScript, même s'il est d'une autre origine. */
export function isEditorFrame(extensionId: string): Promise<boolean> {
  return new Promise(resolve => {
    const type = `web-audit-scope:${extensionId}`;
    const nonce = crypto.randomUUID();
    const finish = (allowed: boolean) => {
      clearTimeout(timeout);
      window.removeEventListener('message', onMessage);
      resolve(allowed);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.type === type
        && event.data.nonce === nonce && typeof event.data.allowed === 'boolean') finish(event.data.allowed);
    };
    const timeout = setTimeout(() => finish(false), 1000);
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type, nonce }, '*');
  });
}
