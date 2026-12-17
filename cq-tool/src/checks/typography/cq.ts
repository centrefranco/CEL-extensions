import type { TextCheck } from '../../core/types';
import { detectBeforeSign, detectStraightApostrophe } from './shared';

export const additionalTypography: readonly TextCheck[] = [
  { id: 'FR_NBSP_DOLLAR', family: 'typography', label: 'Espace insécable avant $', custom: false, target: 'text',
    detect: input => detectBeforeSign(input, 'FR_NBSP_DOLLAR', '$') },
  { id: 'FR_NBSP_DASH', family: 'typography', label: 'Espace insécable avant –', custom: false, target: 'text',
    detect: input => detectBeforeSign(input, 'FR_NBSP_DASH', '–') },
  { id: 'FR_APOSTROPHE_STRAIGHT', family: 'typography', label: 'Apostrophe droite dans le texte français', custom: false, target: 'text',
    detect: detectStraightApostrophe },
];
