import { coveredByCause, displayOrder, shownCauses, SPECIFIC_CAUSES } from './hierarchy';
import { heatmapClassFor } from '../analysis/main-finding';
import { buildSummary } from '../summary/summary';

const p = (name_en: string, probability: number, threshold = 0.3, display_threshold?: number) => ({
  name_en,
  probability,
  threshold,
  is_detected: probability >= threshold,
  display_threshold,
});

describe('ієрархія показу (затемнення, розширене середостіння)', () => {
  it('конкретні причини затемнення: ателектаз, набряк, консолідація, пневмонія, ураження легень', () => {
    expect([...SPECIFIC_CAUSES['Lung Opacity']].sort()).toEqual(
      ['Atelectasis', 'Consolidation', 'Edema', 'Lung Lesion', 'Pneumonia'].sort(),
    );
    expect(SPECIFIC_CAUSES['Enlarged Cardiomediastinum']).toEqual(['Cardiomegaly']);
  });

  it('причина з рівнем не нижчим за загальну ознаку ховає її', () => {
    const preds = [p('Lung Opacity', 0.9), p('Atelectasis', 0.4), p('Edema', 0.8), p('Pneumonia', 0.1)];
    expect(shownCauses(preds[0], preds)).toEqual(['Edema']);
    expect(coveredByCause(preds[0], preds)).toBe(true);
    expect(coveredByCause(preds[1], preds)).toBe(false);
  });

  it('«можливо» не ховає «ймовірно», а «ймовірно» ховає і «ймовірно», і «можливо»', () => {
    const likelyOpacity = [p('Lung Opacity', 0.73), p('Pneumonia', 0.36)];
    expect(coveredByCause(likelyOpacity[0], likelyOpacity)).toBe(false);
    const possibleOpacity = [p('Lung Opacity', 0.4), p('Pneumonia', 0.36)];
    expect(coveredByCause(possibleOpacity[0], possibleOpacity)).toBe(true);
    const bothLikely = [p('Lung Opacity', 0.73), p('Pneumonia', 0.6)];
    expect(coveredByCause(bothLikely[0], bothLikely)).toBe(true);
  });

  it('Opacity likely 73% + Pneumonia possible 36%: першою й з тепловою картою йде Opacity, у висновку обидві', () => {
    const preds = [
      { ...p('Pneumonia', 0.36), id: 1 },
      { ...p('Lung Opacity', 0.73), id: 2 },
      { ...p('Support Devices', 0.95), id: 3 },
    ];
    expect([...preds].sort(displayOrder).map((x) => x.name_en)).toEqual([
      'Lung Opacity',
      'Support Devices',
      'Pneumonia',
    ]);
    expect(heatmapClassFor(preds as never)?.name_en).toBe('Lung Opacity');
    const text = buildSummary({ predictions: preds as never, unreliable: false, inputWarnings: [] }, 'en');
    expect(text).toContain('Likely signs: lung opacity.');
    expect(text).toContain('Possible signs: pneumonia.');
  });

  it('без показаної причини затемнення лишається', () => {
    const preds = [p('Lung Opacity', 0.9), p('Atelectasis', 0.1), p('Consolidation', 0.2)];
    expect(coveredByCause(preds[0], preds)).toBe(false);
  });

  it('причина нижче порогу показу (spec90), не показана, затемнення лишається', () => {
    const preds = [p('Lung Opacity', 0.9), p('Atelectasis', 0.42, 0.3, 0.6)];
    expect(coveredByCause(preds[0], preds)).toBe(false);
  });

  it('кардіомегалія ховає розширене середостіння, але не навпаки', () => {
    const preds = [p('Enlarged Cardiomediastinum', 0.7), p('Cardiomegaly', 0.6)];
    expect(coveredByCause(preds[0], preds)).toBe(true);
    expect(coveredByCause(preds[1], preds)).toBe(false);
  });
});
