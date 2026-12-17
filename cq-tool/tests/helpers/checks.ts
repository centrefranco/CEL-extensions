import type { AuditFilters, CheckId } from '../../src/core/types';

/** Sous-ensemble des cas historiques : ces tests isolent leurs règles et courses de session.
 * Les parcours navigateur et frontend.test.ts vérifient le catalogue complet par défaut.
 */
export const REFERENCE_CHECK_IDS: readonly CheckId[] = ['IMG_ALT_ABSENT', 'FR_NBSP_COLON', 'FR_NBSP_QUOTE_OPEN',
  'FR_NBSP_QUOTE_CLOSE', 'FR_NBSP_PERCENT', 'FR_NBSP_A_GRAVE', 'FR_NBSP_Y', 'STRUCT_CONSECUTIVE_UL'];

export const NO_FILTERS: AuditFilters = { typography: false, images: false, structure: false, links: false, references: false,
  headings: false, forms: false, responsive: false, content: false, publication: false, accessibility: false };
