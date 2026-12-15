import type { Prediction } from '../api/types';
import { levelOf } from './format';

const LEVEL_RANK = { likely: 0, possible: 1, unlikely: 2 } as const;
const LAST = new Set(['Support Devices', 'No Finding']);

export function displayOrder(a: Prediction, b: Prediction): number {
  return (
    LEVEL_RANK[levelOf(a)] - LEVEL_RANK[levelOf(b)] ||
    Number(LAST.has(a.name_en)) - Number(LAST.has(b.name_en)) ||
    b.probability - a.probability
  );
}

export function isMain(p: Prediction): boolean {
  if (p.covered_by?.length) return false;
  const level = levelOf(p);
  return (
    Boolean(p.affects_risk) || level === 'likely' || (level === 'possible' && p.name_en !== 'No Finding')
  );
}

export function visibleConditions(preds: readonly Prediction[]): Prediction[] {
  return [...preds].sort(displayOrder).filter(isMain);
}

export function mainFindingClass(preds: readonly Prediction[]): number | null {
  return (
    visibleConditions(preds).find((p) => p.name_en !== 'No Finding' && levelOf(p) !== 'unlikely')?.id ?? null
  );
}

export const PREFETCH_COUNT = 3;

export function prefetchClasses(
  preds: readonly Prediction[],
  selected: number | null,
  ready: readonly number[],
) {
  const have = new Set(ready);
  return visibleConditions(preds)
    .filter((p) => p.name_en !== 'No Finding' && p.id !== selected)
    .slice(0, PREFETCH_COUNT)
    .map((p) => p.id)
    .filter((id) => !have.has(id));
}

const requested = new Set<string>();

function load(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = img.onerror = () => resolve();
    img.src = url;
  });
}

export async function prefetchHeatmaps(urls: readonly string[]): Promise<void> {
  for (const url of urls) {
    if (requested.has(url)) continue;
    requested.add(url);
    await load(url);
  }
}
