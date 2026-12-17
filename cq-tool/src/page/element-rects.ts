/** Un lien inline peut avoir une boîte de ligne plus petite que son image cliquable. */
export function elementClientRects(element: Element): DOMRect[] {
  const rects = Array.from(element.getClientRects());
  if (!element.matches('a,[role="link"],button,[role="button"]') || !element.querySelector('img,svg,video,canvas')) return rects;
  const display = element.ownerDocument.defaultView!.getComputedStyle(element).display;
  if (display !== 'inline' && display !== 'inline flow') return rects;
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  const bounds = range.getBoundingClientRect();
  return bounds.width > 0 && bounds.height > 0 ? [bounds] : rects;
}
