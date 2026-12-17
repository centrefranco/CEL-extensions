/** Identifiants du catalogue défini dans PLAN_EXTENSION.md. */
export type CheckId =
  | 'CQ_INLINE_STYLE' | 'CQ_P_BR_START' | 'CQ_P_BR_END' | 'CQ_LI_BR_START' | 'CQ_LI_BR_END'
  | 'IMG_ALT_LONG' | 'IMG_ALT_DECORATIVE' | 'HEADING_H1_MULTIPLE' | 'TEXT_TOO_SMALL'
  | 'FULLSCREEN_TARGET' | 'CPLUS_NBSP_WRAPPER' | 'LINK_BLANK_NOOPENER'
  | 'FR_APOSTROPHE_STRAIGHT' | 'FR_NBSP_DOLLAR' | 'FR_NBSP_DASH' | 'STRUCT_CONSECUTIVE_OL'
  | 'KEYBOARD_TABINDEX_POSITIVE' | 'KEYBOARD_CONTROL_UNREACHABLE' | 'ARIA_HIDDEN_FOCUS'
  | 'TARGET_SIZE' | 'TEXT_CONTRAST' | 'TEXT_CONTRAST_REVIEW' | 'IFRAME_NAME_MISSING' | 'TABLE_HEADERS' | 'PAGE_ZOOM_RESTRICTED'
  | 'LINK_ANCHOR_MISSING' | 'LINK_PLACEHOLDER' | 'LINK_NAME_MISSING' | 'BUTTON_NAME_MISSING'
  | 'REFERENCE_MISSING' | 'LABEL_INVALID'
  | 'HEADING_EMPTY' | 'HEADING_H1_MISSING' | 'HEADING_LEVEL_SKIP'
  | 'FIELD_NAME_MISSING' | 'FIELD_PLACEHOLDER_ONLY' | 'FIELD_ERROR_UNASSOCIATED'
  | 'RESPONSIVE_OVERFLOW' | 'IMG_BROKEN' | 'IMG_OVERSIZED'
  | 'CONTENT_PLACEHOLDER' | 'LINK_DEVELOPMENT' | 'PAGE_TITLE_MISSING' | 'PAGE_LANG_MISSING' | 'PAGE_LANG_INVALID' | 'PAGE_NOINDEX'
  | 'STRUCT_CONSECUTIVE_UL'
  | 'IMG_ALT_ABSENT'
  | 'FR_NBSP_COLON'
  | 'FR_NBSP_QUOTE_OPEN'
  | 'FR_NBSP_QUOTE_CLOSE'
  | 'FR_NBSP_PERCENT'
  | 'FR_NBSP_A_GRAVE'
  | 'FR_NBSP_Y';

export interface LanguageInfo {
  tag: string | null;
  isFrench: boolean;
  usedFallback: boolean;
}

/** Offsets UTF-16, comme Text et Range. Le texte source n'est pas réécrit. */
export interface TextSegment {
  start: number;
  end: number;
  node: Text;
  sourceStart: number;
  sourceEnd: number;
  language: LanguageInfo;
}

export interface TextBlock {
  id: string;
  root: Element;
  text: string;
  segments: readonly TextSegment[];
  version: number;
  /** Snapshot du contexte du bloc pour détecter aussi un nœud intercalé. */
  context: string;
}

/** Contrat indépendant du DOM utilisé par les détecteurs typographiques. */
export interface TextInput {
  text: string;
  languageAt: (offset: number) => LanguageInfo;
}

export interface TextDiagnostic {
  checkId: CheckId;
  start: number;
  end: number;
  /** Caractère porteur de la règle, utilisé pour la langue et les espaces absentes. */
  anchor: number;
}

export interface CheckMetadata {
  id: CheckId;
  family: CheckFamily;
  label: string;
  custom: boolean;
  target: 'text' | 'element' | 'elements' | 'inspection';
}

export interface TextCheck extends CheckMetadata {
  target: 'text';
  detect: (input: TextInput) => TextDiagnostic[];
}

export type Target =
  | { kind: 'inspection'; element: Element; validate: () => boolean; pageInfo?: boolean }
  | { kind: 'frame'; frameId: number; documentToken: string; resultId: string }
  | { kind: 'text'; block: TextBlock; start: number; end: number; anchor: number }
  | { kind: 'element'; element: Element; expectedAlt: string | null }
  | { kind: 'elements'; elements: readonly Element[] };

export interface AuditResult {
  id: string;
  sessionId: number;
  version: number;
  checkId: CheckId;
  message: string;
  target: Target;
  language: LanguageInfo | null;
  excerpt: string;
  order: number;
  valid: boolean;
  fixId?: string;
  frameLabel?: string;
  level?: 'error' | 'review';
  detail?: string;
  pageInfo?: boolean;
}

export type CheckFamily = 'typography' | 'images' | 'structure' | 'links' | 'references' | 'headings' | 'forms' | 'responsive' | 'content' | 'publication' | 'accessibility';

export type SessionStatus = 'idle' | 'analyzing' | 'live' | 'updating' | 'outdated' | 'stopped' | 'error';

export interface Coverage {
  partial: boolean;
  limitations: readonly string[];
  usedLanguageFallback: boolean;
}

export interface SessionSnapshot {
  status: SessionStatus;
  results: readonly AuditResult[];
  coverage: Coverage;
  error: string | null;
  notice?: string | null;
  filters: AuditFilters;
  autoScan: boolean;
  excludeMediaFrames?: boolean;
  showImageAlts?: boolean;
  showHeadingLevels?: boolean;
  showTabOrder?: boolean;
  correcting?: boolean;
  canUndo?: boolean;
}

export interface FixReply { ok: boolean; undoId?: string; message: string }

export interface AuditFilters {
  typography: boolean;
  images: boolean;
  /** Absence = affiché, pour les préférences antérieures à ce contrôle. */
  structure?: boolean;
  links?: boolean;
  references?: boolean;
  headings?: boolean;
  forms?: boolean;
  responsive?: boolean;
  content?: boolean;
  publication?: boolean;
  accessibility?: boolean;
  /** Les règles absentes sont affichées; compatible avec les anciens filtres par famille. */
  rules?: Partial<Record<CheckId, boolean>>;
}
