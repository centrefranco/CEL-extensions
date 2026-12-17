import { isExtensionNode } from '../page/exclusions';
import type { FrameVisibility } from './protocol';

/** Ce canal DOM ne transporte que défilement et présence des cadres, jamais de résultats ou commandes d’analyse. */
export function installFrameReveal(view: Window, extensionId: string) {
  const type = `web-audit-reveal:${extensionId}`;
  const presence = `web-audit-presence:${extensionId}`;
  const scope = `web-audit-scope:${extensionId}`;
  const children = new Map<MessageEventSource, { element: Element; documentToken: string }>();
  let changed = () => {};
  let previous = '';
  const visible = (element: Element): boolean => {
    if (!element.isConnected) return false;
    let ancestor: Element | null = element;
    while (ancestor) {
      const style = view.getComputedStyle(ancestor);
      if (ancestor.hasAttribute('hidden') || style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return false;
      if (ancestor.tagName === 'DETAILS' && !ancestor.hasAttribute('open')) {
        const summary = Array.from(ancestor.children).find(child => child.tagName === 'SUMMARY');
        if (!summary?.contains(element)) return false;
      }
      ancestor = ancestor.parentElement;
    }
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const visibility = (): FrameVisibility[] => [...children.values()].map(({ element, documentToken }) => ({ documentToken, visible: visible(element) }));
  const update = () => {
    const next = JSON.stringify(visibility());
    if (next !== previous) { previous = next; changed(); }
    for (const [source, child] of children) if (!child.element.isConnected) children.delete(source);
  };
  const reveal = () => { if (view.parent !== view) view.parent.postMessage({ type }, '*'); };
  const onMessage = (event: MessageEvent) => {
    if (!event.data || ![type, presence, scope].includes(event.data.type) || !event.source) return;
    const frame = Array.from(view.document.querySelectorAll('iframe, frame'))
      .find(element => (element as HTMLIFrameElement).contentWindow === event.source);
    if (!frame) return;
    if (event.data.type === scope) {
      if (typeof event.data.nonce === 'string') (frame as HTMLIFrameElement).contentWindow?.postMessage({
        type: scope, nonce: event.data.nonce, allowed: frame.matches('iframe#editorFrame'), src: (frame as HTMLIFrameElement).src,
      }, '*');
      return;
    }
    if (event.data.type === presence) {
      if (typeof event.data.documentToken !== 'string') return;
      children.set(event.source, { element: frame, documentToken: event.data.documentToken });
      update();
      return;
    }
    frame.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    reveal();
  };
  view.addEventListener('message', onMessage);
  const observer = new MutationObserver(records => {
    if (records.some(record => !isExtensionNode(record.target))) update();
  });
  observer.observe(view.document, { subtree: true, childList: true, attributes: true });
  view.addEventListener('resize', update, { passive: true });
  return {
    reveal, visibility,
    register: (documentToken: string) => { if (view.parent !== view) view.parent.postMessage({ type: presence, documentToken }, '*'); },
    onChanged: (callback: () => void) => { changed = callback; },
    destroy: () => { observer.disconnect(); children.clear(); view.removeEventListener('message', onMessage); view.removeEventListener('resize', update); },
  };
}
