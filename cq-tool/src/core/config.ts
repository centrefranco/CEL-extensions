import type { CheckId } from './types';
import { CHECKS } from './registry';

/** Tous les contrôles sont exécutés dans la page et les iframes.
 * Les filtres influencent uniquement l’affichage, jamais la détection.
 */
export const DEFAULT_CHECK_IDS: readonly CheckId[] = CHECKS.map(check => check.id);
