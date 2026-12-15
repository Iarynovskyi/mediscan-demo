import { shownCauses } from '../common/hierarchy';
import { levelForDisplay } from '../common/levels';
import type { Prediction } from '../common/types';

export function heatmapClassFor(preds: readonly Prediction[], chosen?: number | null): Prediction | null {
  if (chosen !== null && chosen !== undefined) {
    const p = preds.find((x) => x.id === chosen);
    if (p) return p;
  }
  const rank = (p: Prediction) => (p.name_en === 'Support Devices' ? 1 : 0);
  return (
    preds
      .filter(
        (p) =>
          p.name_en !== 'No Finding' && levelForDisplay(p) !== 'unlikely' && !shownCauses(p, preds).length,
      )
      .sort((a, b) => rank(a) - rank(b) || b.probability - a.probability)[0] ?? null
  );
}

export function mainFindingClass(preds: readonly Prediction[]): number | null {
  return heatmapClassFor(preds)?.id ?? null;
}
