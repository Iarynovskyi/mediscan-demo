import { levelForDisplay, type LevelInput } from './levels';
import type { Level } from './types';

export const SPECIFIC_CAUSES: Readonly<Record<string, readonly string[]>> = {
  'Lung Opacity': ['Atelectasis', 'Edema', 'Consolidation', 'Pneumonia', 'Lung Lesion'],
  'Enlarged Cardiomediastinum': ['Cardiomegaly'],
};

export const GENERAL_SIGNS: ReadonlySet<string> = new Set(Object.keys(SPECIFIC_CAUSES));

const LEVEL_RANK: Record<Level, number> = { likely: 0, possible: 1, unlikely: 2 };
const LAST = new Set(['Support Devices', 'No Finding']);

type Named = LevelInput & { name_en: string };

export function shownCauses(p: Named, preds: readonly Named[]): string[] {
  const causes = SPECIFIC_CAUSES[p.name_en];
  if (!causes) return [];
  const own = LEVEL_RANK[levelForDisplay(p)];
  return preds
    .filter((c) => causes.includes(c.name_en))
    .filter((c) => {
      const level = levelForDisplay(c);
      return level !== 'unlikely' && LEVEL_RANK[level] <= own;
    })
    .map((c) => c.name_en);
}

export function coveredByCause(p: Named, preds: readonly Named[]): boolean {
  return shownCauses(p, preds).length > 0;
}

export function displayOrder<T extends Named>(a: T, b: T): number {
  return (
    LEVEL_RANK[levelForDisplay(a)] - LEVEL_RANK[levelForDisplay(b)] ||
    Number(LAST.has(a.name_en)) - Number(LAST.has(b.name_en)) ||
    b.probability - a.probability
  );
}
