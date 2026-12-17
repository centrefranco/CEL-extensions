/** Rectangle visible, limité à la fenêtre et aux ancêtres qui rognent leur contenu. */
export function clippedRect(rect: DOMRect, element: Element, view: Window): { left: number; top: number; width: number; height: number } | null {
  let left = Math.max(0, rect.left), top = Math.max(0, rect.top);
  let right = Math.min(view.innerWidth, rect.right), bottom = Math.min(view.innerHeight, rect.bottom);
  let parent = element.parentElement;
  while (parent) {
    const style = view.getComputedStyle(parent);
    const bounds = parent.getBoundingClientRect();
    if (/(auto|scroll|hidden|clip)/.test(style.overflowX)) { left = Math.max(left, bounds.left); right = Math.min(right, bounds.right); }
    if (/(auto|scroll|hidden|clip)/.test(style.overflowY)) { top = Math.max(top, bounds.top); bottom = Math.min(bottom, bounds.bottom); }
    parent = parent.parentElement;
  }
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}
