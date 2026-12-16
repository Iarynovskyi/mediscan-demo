import type { Level, Risk, RiskReason, RiskStateRef } from '../api/types';
import i18n from '../i18n';
import { classNameLower, pct } from './format';

const t = (key: string, opts: Record<string, unknown> = {}) => i18n.t(key, opts) as string;

export interface LevelRuleParams {
  likelyMin: number;
  displayMethod?: string;
  noFindingCapped?: boolean;
}

export interface RiskRuleParams {
  critical: string[];
  highProbability: number;
  nonPathology: string[];
  generalSigns?: string[];
}

function list(items: string[]): string {
  return items.join(', ');
}

export function levelRuleText(p: LevelRuleParams): string {
  return [
    t('common:rules.level', { likely: pct(p.likelyMin) }),
    p.displayMethod && p.displayMethod !== 'risk' ? t('common:rules.levelDisplay') : '',
    p.noFindingCapped !== false ? t('common:rules.noFindingCap') : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function riskRuleText(p: RiskRuleParams): string {
  const quoted = p.nonPathology.map((en) =>
    i18n.language === 'uk' ? `«${className(en)}»` : `“${className(en)}”`,
  );
  return [
    t('common:rules.riskHigh', {
      critical: list(p.critical.map(classNameLower)),
      high: pct(p.highProbability),
    }),
    p.generalSigns?.length
      ? t('common:rules.riskGeneral', { list: list(p.generalSigns.map(classNameLower)) })
      : '',
    t('common:rules.riskLow'),
    t('common:rules.riskMid'),
    t('common:rules.nonPathology', { list: quoted.join(t('study:and')) }),
  ]
    .filter(Boolean)
    .join(' ');
}

function className(en: string): string {
  return t(`common:class.${en}`, { defaultValue: en });
}

function stateList(groups: (RiskStateRef[] | undefined)[]): string {
  const seen = new Set<string>();
  return groups
    .flatMap((g) => g ?? [])
    .filter((p) => !seen.has(p.name_en) && seen.add(p.name_en))
    .map((p) => `${className(p.name_en)} ${pct(p.probability)}`)
    .join(', ');
}

export function riskWhyText(r: RiskReason | null | undefined, risk: Risk | null): string | null {
  if (risk === 'low') return t('study:why.nothing');
  if (!r || r.risk !== risk) return null;
  if (r.risk === 'high') {
    const list = stateList([r.criticalLikely, r.strong]);
    return list ? `${list}.` : null;
  }
  const list = stateList([r.criticalPossible, r.likelyNonCritical, r.generalStrong, r.hiddenPossible]);
  if (!list) return null;
  return r.criticalPossible.length ? `${list}.` : `${list}. ${t('study:why.noCritical')}`;
}

export function levelNoteText(
  note: { pathologies: { name_en: string; probability: number; level: Level }[] } | null | undefined,
): string | null {
  if (!note) return null;
  const found = note.pathologies;
  if (!found.length) return t('study:levelNote.none');
  const allPossible = found.every((x) => x.level === 'possible');
  const key = allPossible ? 'study:levelNote.possible' : 'study:levelNote.any';
  return t(key, {
    count: found.length,
    list: found.map((x) => `${classNameLower(x.name_en)} (${pct(x.probability)})`).join(', '),
  });
}
