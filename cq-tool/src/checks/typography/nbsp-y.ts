import type { TextCheck } from '../../core/types';
import { detectAfterIsolatedWord } from './shared';

export const nbspY: TextCheck = {
  id: 'FR_NBSP_Y',
  family: 'typography',
  label: 'Espace insécable après y',
  custom: true,
  target: 'text',
  detect: (input) => detectAfterIsolatedWord(input, 'y', 'FR_NBSP_Y'),
};
