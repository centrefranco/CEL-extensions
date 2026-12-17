import type { AuditFilters, AuditResult, Coverage, SessionSnapshot, SessionStatus } from '../core/types';
import { CHECKS } from '../core/registry';

export interface FrameControl {
  epoch: string;
  revision: number;
  active: boolean;
  autoScan: boolean;
  filters: AuditFilters;
  scan: boolean;
  excludeMediaFrames?: boolean;
  showImageAlts?: boolean;
  showHeadingLevels?: boolean;
  showTabOrder?: boolean;
}

export type FrameResult = Pick<AuditResult, 'id' | 'sessionId' | 'version' | 'checkId' | 'message' | 'language' | 'excerpt' | 'order' | 'valid' | 'fixId' | 'level' | 'detail' | 'pageInfo'>;

export interface FrameVisibility { documentToken: string; visible: boolean }

export interface FrameSnapshot {
  epoch: string;
  revision: number;
  documentToken: string;
  label: string;
  status: SessionStatus;
  results: FrameResult[];
  coverage: Coverage;
  error: string | null;
  children: FrameVisibility[];
}

export interface FrameEntry {
  frameId: number;
  parentFrameId: number;
  snapshot: FrameSnapshot;
}

const statuses = new Set<unknown>(['idle', 'analyzing', 'live', 'updating', 'outdated', 'stopped', 'error']);
const checks = new Set<unknown>(CHECKS.map(check => check.id));
export const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export function isFrameControl(value: unknown): value is FrameControl {
  return record(value) && typeof value.epoch === 'string' && typeof value.revision === 'number' && Number.isSafeInteger(value.revision)
    && typeof value.active === 'boolean' && typeof value.autoScan === 'boolean' && typeof value.scan === 'boolean'
    && (value.excludeMediaFrames === undefined || typeof value.excludeMediaFrames === 'boolean')
    && (value.showImageAlts === undefined || typeof value.showImageAlts === 'boolean')
    && (value.showHeadingLevels === undefined || typeof value.showHeadingLevels === 'boolean')
    && (value.showTabOrder === undefined || typeof value.showTabOrder === 'boolean')
    && record(value.filters) && typeof value.filters.typography === 'boolean' && typeof value.filters.images === 'boolean';
}

export function isFrameSnapshot(value: unknown): value is FrameSnapshot {
  return record(value) && typeof value.epoch === 'string' && typeof value.revision === 'number'
    && typeof value.documentToken === 'string' && typeof value.label === 'string' && statuses.has(value.status)
    && (value.error === null || typeof value.error === 'string') && record(value.coverage)
    && Array.isArray(value.children) && value.children.every(item => record(item) && typeof item.documentToken === 'string' && typeof item.visible === 'boolean')
    && typeof value.coverage.partial === 'boolean' && typeof value.coverage.usedLanguageFallback === 'boolean'
    && Array.isArray(value.coverage.limitations) && value.coverage.limitations.every(item => typeof item === 'string')
    && Array.isArray(value.results) && value.results.every(item => record(item) && typeof item.id === 'string'
      && checks.has(item.checkId) && typeof item.sessionId === 'number' && typeof item.version === 'number'
      && typeof item.message === 'string' && typeof item.excerpt === 'string' && typeof item.order === 'number' && typeof item.valid === 'boolean'
      && (item.fixId === undefined || item.fixId === 'insert-nbsp')
      && (item.level === undefined || item.level === 'error' || item.level === 'review')
      && (item.detail === undefined || typeof item.detail === 'string')
      && (item.pageInfo === undefined || typeof item.pageInfo === 'boolean')
      && (item.language === null || (record(item.language) && (item.language.tag === null || typeof item.language.tag === 'string')
        && typeof item.language.isFrench === 'boolean' && typeof item.language.usedFallback === 'boolean')));
}

/** Les cibles DOM restent dans le cadre : seuls les libellés et identifiants circulent. */
export function frameSnapshot(snapshot: SessionSnapshot, control: FrameControl, documentToken: string, document: Document, children: FrameVisibility[]): FrameSnapshot {
  return {
    epoch: control.epoch, revision: control.revision, documentToken,
    label: document.title.trim() || new URL(document.URL).hostname || 'Cadre intégré',
    status: snapshot.status, error: snapshot.error, coverage: { ...snapshot.coverage },
    children,
    results: snapshot.results.map(({ id, sessionId, version, checkId, message, language, excerpt, order, valid, fixId, level, detail, pageInfo }) => ({
      id, sessionId, version, checkId, message, language, excerpt, order, valid, ...(fixId ? { fixId } : {}),
      ...(level ? { level } : {}), ...(detail ? { detail } : {}),
      ...(pageInfo ? { pageInfo: true } : {}),
    })),
  };
}
