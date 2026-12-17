import type { LanguageInfo } from '../core/types';

const fallback = (): LanguageInfo => ({ tag: null, isFrench: true, usedFallback: true });
const languages = new Map<string, LanguageInfo>();

function parseLanguage(value: string): LanguageInfo {
  let info = languages.get(value);
  if (!info) {
    try {
      const locale = new Intl.Locale(value);
      info = { tag: locale.toString(), isFrench: locale.language === 'fr', usedFallback: false };
    } catch {
      info = fallback();
    }
    // Ce cache ne conserve ni nœuds ni contenu de page et reste borné.
    if (languages.size >= 64) languages.delete(languages.keys().next().value!);
    languages.set(value, info);
  }
  return { ...info };
}

/** Hypothèse du prototype : une déclaration vide ou invalide arrête l'héritage. */
export function resolveLanguage(node: Node): LanguageInfo {
  let element = node.nodeType === 1 ? node as Element : node.parentElement;
  while (element) {
    if (element.hasAttribute('lang')) {
      const value = element.getAttribute('lang')?.trim();
      if (!value) return fallback();
      return parseLanguage(value);
    }
    element = element.parentElement;
  }
  return fallback();
}
