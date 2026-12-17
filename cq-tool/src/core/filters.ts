import type { AuditFilters, AuditResult, CheckFamily, CheckId } from './types';
import { CHECKS } from './registry';

export const FAMILIES: readonly CheckFamily[] = ['typography', 'images', 'structure', 'links', 'references', 'headings', 'forms', 'responsive', 'content', 'publication', 'accessibility'];

export function readFilters(value: unknown): AuditFilters {
  if (typeof value !== 'object' || value === null) return { typography: true, images: true };
  const filters: AuditFilters = {
    typography: 'typography' in value && typeof value.typography === 'boolean' ? value.typography : true,
    images: 'images' in value && typeof value.images === 'boolean' ? value.images : true,
  };
  for (const family of FAMILIES) if (family !== 'typography' && family !== 'images' && family in value
    && (value as Record<string, unknown>)[family] === false) filters[family] = false;
  if ('rules' in value && typeof value.rules === 'object' && value.rules !== null) {
    const rules: AuditFilters['rules'] = {};
    for (const { id } of CHECKS) {
      if (Object.hasOwn(value.rules, id) && (value.rules as Record<string, unknown>)[id] === false) rules[id] = false;
    }
    if (Object.keys(rules).length) filters.rules = rules;
  }
  return filters;
}

export function isCheckVisible(id: CheckId, filters: AuditFilters): boolean {
  const family = CHECKS.find(check => check.id === id)?.family;
  return !!family && filters[family] !== false && filters.rules?.[id] !== false;
}

export function sameFilters(left: AuditFilters, right: AuditFilters): boolean {
  return FAMILIES.every(family => (left[family] !== false) === (right[family] !== false))
    && CHECKS.every(({ id }) => (left.rules?.[id] !== false) === (right.rules?.[id] !== false));
}

export function setFamilyVisible(filters: AuditFilters, family: CheckFamily, visible: boolean): AuditFilters {
  const rules = { ...filters.rules };
  for (const check of CHECKS) if (check.family === family) delete rules[check.id];
  return readFilters({ ...filters, [family]: visible, rules });
}

export function setCheckVisible(filters: AuditFilters, id: CheckId, visible: boolean): AuditFilters {
  const family = CHECKS.find(check => check.id === id)!.family;
  const rules = { ...filters.rules };
  // Réactiver une seule règle d’une famille masquée ne réactive pas ses voisines.
  if (filters[family] === false) for (const check of CHECKS) if (check.family === family) rules[check.id] = false;
  rules[id] = visible;
  return readFilters({ ...filters, [family]: true, rules });
}

export function visibleResults(results: readonly AuditResult[], filters: AuditFilters): AuditResult[] {
  return results.filter(result => result.valid && isCheckVisible(result.checkId, filters));
}
