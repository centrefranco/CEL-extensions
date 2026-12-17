import type { CheckId, CheckMetadata } from '../../core/types';
import { createPageReadCache, isExcluded } from '../../page/exclusions';
import type { AddInspection } from './accessibility';

const rule = (id: CheckId, family: CheckMetadata['family'], label: string): CheckMetadata => ({ id, family, label, custom: false, target: 'inspection' });
export const CQ_CHECKS: readonly CheckMetadata[] = [
  rule('CQ_INLINE_STYLE', 'structure', 'Style en ligne sur le contenu'),
  rule('CQ_P_BR_START', 'structure', 'Saut de ligne au début du paragraphe'),
  rule('CQ_P_BR_END', 'structure', 'Saut de ligne à la fin du paragraphe'),
  rule('CQ_LI_BR_START', 'structure', 'Saut de ligne au début de l’élément de liste'),
  rule('CQ_LI_BR_END', 'structure', 'Saut de ligne à la fin de l’élément de liste'),
  rule('IMG_ALT_LONG', 'images', 'Texte alternatif de plus de 240 caractères'),
  rule('IMG_ALT_DECORATIVE', 'images', 'Texte alternatif « Décoratif » ou « Décorative »'),
  rule('HEADING_H1_MULTIPLE', 'headings', 'Plusieurs titres H1'),
  rule('TEXT_TOO_SMALL', 'accessibility', 'Texte inférieur à 12 px CSS'),
  rule('FULLSCREEN_TARGET', 'references', 'Cible du bouton plein écran incohérente'),
  rule('CPLUS_NBSP_WRAPPER', 'structure', 'Espace insécable enveloppée dans Creator+'),
  rule('LINK_BLANK_NOOPENER', 'links', 'Nouvel onglet sans noopener explicite'),
];

// Classes reprises de cq-tools/custom-rules/nbsp-wrapper-cplus.js.
const creatorProps = [
  'd2l-cplus-instructions', 'd2l-collapsible-panel-header-primary', 'instruction',
  'd2l-cplus-click-to-reveal-intro', 'd2l-card-content', 'd2l-cplus-flipcards-title',
  'd2l-cplus-flipcards-text-content', 'd2l-flip-card-front-body', 'd2l-flip-card-back-body',
  'd2l-cplus-carousel-slide-title', 'd2l-cplus-timeline-panel-title', 'd2l-cplus-callout-title',
  'd2l-cplus-stylized-quote-container', 'd2l-tab-text-container',
].map(value => `.${value}`).join(',');
const components = [
  { parent: '.storyline-v2CelMed', media: 'iframe', prefix: 'storyline-' },
  { parent: '.fullimg-v2CelMed', media: 'img', prefix: 'fullimage-' },
  { parent: '.mediaImg-v2CelMed', media: 'img', prefix: 'image-' },
];
const componentSelector = components.map(component => component.parent).join(',');
const inlineTags = new Set(['SPAN', 'STRONG', 'EM', 'B', 'I', 'U', 'S', 'A', 'SMALL', 'MARK', 'ABBR', 'SUP', 'SUB']);

/** Ignore les enveloppes inline, espaces et commentaires, mais pas les images ou blocs. */
function edgeBreak(element: Element, end: boolean): boolean {
  const edge = (parent: Element): Node | null => {
    const children = Array.from(parent.childNodes);
    if (end) children.reverse();
    for (const node of children) {
      if (node.nodeType === 8 || node.nodeType === 3 && !node.textContent?.trim()) continue;
      if (node.nodeType !== 1) return node;
      const child = node as Element;
      if (isExcluded(child)) continue;
      if (inlineTags.has(child.tagName)) {
        const nested = edge(child);
        if (!nested) continue;
        return nested;
      }
      return child;
    }
    return null;
  };
  return (edge(element) as Element | null)?.nodeName === 'BR';
}

function creatorWrapper(element: Element): boolean {
  const prop = element.closest(creatorProps);
  return element.matches('span.mce-nbsp-wrap') && !!prop?.closest('.d2l-element')
    && !element.children.length && /^[\s\u00a0]*\u00a0[\s\u00a0]*$/u.test(element.textContent ?? '');
}

function fullscreenIssue(button: Element): string | null {
  const parent = button.closest(componentSelector);
  const spec = components.find(component => parent?.matches(component.parent));
  if (!parent || !spec) return null;
  const media = Array.from(parent.querySelectorAll(spec.media)).filter(element => element.closest(componentSelector) === parent
    && (!element.id || element.id.startsWith(spec.prefix)));
  const target = (button.getAttribute('data-target') ?? '').trim().replace(/^#/u, '');
  const matching = media.filter(element => !!target && element.id === target);
  // Ne pas accepter un id dupliqué, même s’il existe ailleurs dans le document.
  if (matching.length === 1 && Array.from(button.ownerDocument.querySelectorAll('[id]')).filter(element => element.id === target).length === 1) return null;
  const ids = media.map(element => element.id || '(id absent)').join(', ') || '(aucun média reconnu)';
  return `Le bouton vise « ${target || '(cible vide)'} ». Médias de ce composant : ${ids}. Vérifiez la correspondance et l’unicité de l’identifiant.`;
}

interface Options { enabled: ReadonlySet<CheckId>; cancelled: () => boolean; yieldIfNeeded: () => Promise<boolean> }
export async function inspectCq(document: Document, add: AddInspection, options: Options): Promise<void> {
  const reads = createPageReadCache();
  const visible = (element: Element) => !isExcluded(element);
  const imageVisible = (element: Element) => !isExcluded(element, 'image');
  const each = async (selector: string, ids: CheckId[], visit: (element: Element) => void) => {
    if (!ids.some(id => options.enabled.has(id))) return;
    for (const element of document.querySelectorAll(selector)) {
      if (options.cancelled()) return;
      visit(element);
      if (await options.yieldIfNeeded()) reads.clear();
    }
  };
  try {
    await each('span[style],strong[style],em[style],p[style]', ['CQ_INLINE_STYLE'], element => {
      add('CQ_INLINE_STYLE', element, 'review', 'Style en ligne présent : vérifiez si une classe du gabarit devrait être utilisée. Aucune exception pour nowrap ou les paragraphes Creator+.',
        () => visible(element) && element.hasAttribute('style'));
    });
    await each('p,li', ['CQ_P_BR_START', 'CQ_P_BR_END', 'CQ_LI_BR_START', 'CQ_LI_BR_END'], element => {
      for (const end of [false, true]) {
        const id: CheckId = element.tagName === 'P' ? end ? 'CQ_P_BR_END' : 'CQ_P_BR_START' : end ? 'CQ_LI_BR_END' : 'CQ_LI_BR_START';
        add(id, element, 'review', `Saut de ligne au ${end ? 'bout' : 'début'} du contenu : vérifiez si l’espacement devrait être géré par le gabarit.`,
          () => visible(element) && edgeBreak(element, end));
      }
    });
    await each('img[alt]', ['IMG_ALT_LONG', 'IMG_ALT_DECORATIVE'], element => {
      const length = Array.from(element.getAttribute('alt') ?? '').length;
      add('IMG_ALT_LONG', element, 'review', `Texte alternatif de ${length} caractères : dépasse le seuil CQ de 240 caractères. Vérifiez si une description détaillée devrait accompagner l’image.`,
        () => imageVisible(element) && Array.from(element.getAttribute('alt') ?? '').length > 240, false, element.getAttribute('alt') ?? 'Image');
      add('IMG_ALT_DECORATIVE', element, 'review', 'Si cette image est décorative, utilisez alt="". Sinon, décrivez l’information qu’elle transmet. Aucune modification automatique.',
        () => imageVisible(element) && ['Décoratif', 'Décorative'].includes((element.getAttribute('alt') ?? '').trim()), false, element.getAttribute('alt') ?? 'Image');
    });
    await each('h1', ['HEADING_H1_MULTIPLE'], element => {
      add('HEADING_H1_MULTIPLE', element, 'review', 'Plusieurs H1 sont affichés dans ce document : vérifiez quel titre représente le titre principal. Convention CQ à examiner.',
        () => imageVisible(element) && Array.from(document.querySelectorAll('h1')).filter(imageVisible).length > 1);
    });
    await each('body,body *', ['TEXT_TOO_SMALL'], element => {
      if (reads.excluded(element) || element.closest('sup,sub,[role="img"],[aria-hidden="true"]')
        || !Array.from(element.childNodes).some(node => node.nodeType === 3 && !!node.textContent?.trim())) return;
      const size = Number.parseFloat(reads.style(element)?.fontSize ?? '');
      if (!(size > 0 && size < 12)) return;
      add('TEXT_TOO_SMALL', element, 'review', `Texte affiché à ${size} px CSS : inférieur au seuil CQ de 12 px. Taille calculée, y compris les styles hérités.`, () => {
        const current = Number.parseFloat(element.ownerDocument.defaultView?.getComputedStyle(element).fontSize ?? '');
        return visible(element) && !element.closest('sup,sub,[role="img"],[aria-hidden="true"]') && current > 0 && current < 12;
      });
    });
    await each('button[data-target]', ['FULLSCREEN_TARGET'], element => {
      if (!visible(element)) return;
      const detail = fullscreenIssue(element);
      if (detail) add('FULLSCREEN_TARGET', element, 'review', detail, () => visible(element) && fullscreenIssue(element) === detail);
    });
    const markedProps = new Set<Element>();
    await each('span.mce-nbsp-wrap', ['CPLUS_NBSP_WRAPPER'], element => {
      // L’espace seule est difficile à marquer : localiser sa propriété Creator+.
      const prop = element.closest(creatorProps);
      if (!prop || markedProps.has(prop) || !visible(element) || !creatorWrapper(element)) return;
      markedProps.add(prop);
      add('CPLUS_NBSP_WRAPPER', prop, 'review', 'Espace insécable enveloppée dans span.mce-nbsp-wrap dans une propriété Creator+. Vérifiez le nettoyage du contenu.',
        () => visible(prop) && Array.from(prop.querySelectorAll('span.mce-nbsp-wrap')).some(wrapper =>
          wrapper.closest(creatorProps) === prop && visible(wrapper) && creatorWrapper(wrapper)), false, 'Espace insécable · propriété Creator+');
    });
    await each('a[target]', ['LINK_BLANK_NOOPENER'], element => {
      add('LINK_BLANK_NOOPENER', element, 'review', 'Ce lien ouvre un nouvel onglet sans déclaration explicite de rel="noopener". Convention CQ; la destination HTTP n’est pas testée.',
        () => imageVisible(element) && element.getAttribute('target')?.trim().toLowerCase() === '_blank'
          && !(element.getAttribute('rel') ?? '').toLowerCase().split(/\s+/u).includes('noopener'));
    });
  } finally { reads.release(); }
}
