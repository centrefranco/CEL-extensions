import type { TextCheck } from '../../core/types';
import { detectBeforeSign } from './shared';

export const nbspColon: TextCheck = {
  id: 'FR_NBSP_COLON',
  family: 'typography',
  label: 'Espace insécable avant :',
  custom: false,
  target: 'text',
  detect: (input) => detectBeforeSign(input, 'FR_NBSP_COLON', ':'),
};
