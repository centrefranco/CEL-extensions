import type { TextCheck } from '../../core/types';
import { detectAfterOpeningQuote } from './shared';

export const nbspQuoteOpen: TextCheck = {
  id: 'FR_NBSP_QUOTE_OPEN',
  family: 'typography',
  label: 'Espace insécable après «',
  custom: false,
  target: 'text',
  detect: detectAfterOpeningQuote,
};
