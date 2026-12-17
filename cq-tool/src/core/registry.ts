import type { AuditResult, CheckMetadata, TextCheck } from './types';
import { altMissing } from '../checks/images/alt-missing';
import { nbspColon } from '../checks/typography/nbsp-colon';
import { nbspQuoteOpen } from '../checks/typography/nbsp-quote-open';
import { nbspQuoteClose } from '../checks/typography/nbsp-quote-close';
import { nbspPercent } from '../checks/typography/nbsp-percent';
import { nbspAGrave } from '../checks/typography/nbsp-a-grave';
import { nbspY } from '../checks/typography/nbsp-y';
import { consecutiveUl, consecutiveOl } from '../checks/structure/consecutive-ul';
import { additionalTypography } from '../checks/typography/cq';
import { FRONTEND_CHECKS } from '../checks/frontend/catalogue';

export const TEXT_CHECKS: readonly TextCheck[] = [
  nbspColon,
  nbspQuoteOpen,
  nbspQuoteClose,
  nbspPercent,
  nbspAGrave,
  nbspY,
  ...additionalTypography,
];

export const CHECKS: readonly CheckMetadata[] = [altMissing, ...TEXT_CHECKS, consecutiveUl, consecutiveOl, ...FRONTEND_CHECKS];

export function isErrorFinding(result: AuditResult): boolean {
  return result.level === 'error' || result.checkId === 'IMG_ALT_ABSENT';
}
