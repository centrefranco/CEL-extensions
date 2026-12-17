import type { TextCheck } from '../../core/types';
import { detectAfterIsolatedWord } from './shared';

export const nbspAGrave: TextCheck = {
  id: 'FR_NBSP_A_GRAVE',
  family: 'typography',
  label: 'Espace insécable après à',
  custom: true,
  target: 'text',
  detect: (input) => detectAfterIsolatedWord(input, 'à', 'FR_NBSP_A_GRAVE'),
};
