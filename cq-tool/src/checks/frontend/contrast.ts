import { isExcluded } from '../../page/exclusions';

interface Color { r: number; g: number; b: number; alpha: number }
export interface ContrastFinding { kind: 'low' | 'review'; detail: string }
function color(value: string): Color | null {
  if (value === 'transparent') return { r: 0, g: 0, b: 0, alpha: 0 };
  const match = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/u.exec(value);
  return match ? { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), alpha: match[4] === undefined ? 1 : Number(match[4]) } : null;
}
function luminance({ r, g, b }: Color): number {
  const channels = [r, g, b].map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return channels[0]! * 0.2126 + channels[1]! * 0.7152 + channels[2]! * 0.0722;
}
export function contrastFinding(element: Element, styleFor = (node: Element) => node.ownerDocument.defaultView!.getComputedStyle(node),
  excluded = (node: Element) => isExcluded(node, 'text', styleFor)): ContrastFinding | null {
  if (!Array.from(element.childNodes).some(node => node.nodeType === 3 && node.textContent?.trim())
    || excluded(element) || element.closest('[aria-hidden="true"],[inert],:disabled,[aria-disabled="true"]')) return null;
  const style = styleFor(element);
  const foreground = color(style.color);
  let background: Color | null = null;
  let complex = !foreground || foreground.alpha !== 1;
  for (let at: Element | null = element; at; at = at.parentElement) {
    const css = styleFor(at);
    if (css.opacity === '0') return null;
    if (css.opacity && css.opacity !== '1' || css.filter && css.filter !== 'none'
      || css.mixBlendMode && css.mixBlendMode !== 'normal' || css.textShadow && css.textShadow !== 'none') complex = true;
    if (!background) {
      if (css.backgroundImage && css.backgroundImage !== 'none') complex = true;
      const fill = color(css.backgroundColor);
      if (!fill) complex = true;
      else if (fill.alpha === 1) background = fill;
      else if (fill.alpha > 0) complex = true;
    }
  }
  if (!background && /dark/u.test(styleFor(element.ownerDocument.documentElement).colorScheme)) complex = true;
  if (complex) return { kind: 'review', detail: 'Aucun ratio fiable sur ce fond ou avec ces effets. Vérifiez la lisibilité du texte sur les couleurs réellement affichées.' };
  background ??= { r: 255, g: 255, b: 255, alpha: 1 };
  const a = luminance(foreground!), b = luminance(background);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const fontSize = Number.parseFloat(style.fontSize);
  const weight = style.fontWeight === 'bold' ? 700 : Number.parseInt(style.fontWeight, 10);
  const threshold = fontSize >= 24 || fontSize >= 18.6666666667 && weight >= 700 ? 3 : 4.5;
  return ratio < threshold ? { kind: 'low', detail: `Ratio mesuré ${ratio.toFixed(3).replace('.', ',')}:1. Le seuil est de ${String(threshold).replace('.', ',')}:1 pour cette taille et cette graisse.` } : null;
}
