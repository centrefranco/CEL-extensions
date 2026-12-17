import type { CheckMetadata } from '../../core/types';

export const altMissing: CheckMetadata = {
  id: 'IMG_ALT_ABSENT',
  family: 'images',
  label: 'Attribut alt absent',
  custom: false,
  target: 'element',
};

/** Ni title ni aria-label ne remplacent alt; alt="" est accepté. */
export function hasMissingAlt(element: Element): boolean {
  return element.localName === 'img' && !element.hasAttribute('alt');
}
