import type { TextCheck } from '../../core/types';
import { detectBeforeSign } from './shared';

export const nbspQuoteClose: TextCheck = {
  id: 'FR_NBSP_QUOTE_CLOSE',
  family: 'typography',
  label: 'Espace insécable avant »',
  custom: false,
  target: 'text',
  detect: (input) => detectBeforeSign(input, 'FR_NBSP_QUOTE_CLOSE', '»'),
};
