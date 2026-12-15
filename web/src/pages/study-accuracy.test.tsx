import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';

import type { DemoTruth, StudyDetail } from '../api/types';
import { detail, predictions } from '../test/fixtures';
import { mockFetch, renderUi } from '../test/render';
import { StudyPage } from './StudyPage';

function renderStudy(d: StudyDetail) {
  mockFetch({
    [`/api/studies/${d.id}`]: d,
    [`POST /api/studies/${d.id}/lock`]: d.review,
    [`DELETE /api/studies/${d.id}/lock`]: () => ({ status: 204 }),
  });
  return renderUi(
    <Routes>
      <Route path="/studies/:id" element={<StudyPage />} />
    </Routes>,
    { route: `/studies/${d.id}` },
  );
}

const HINT = 'Система часто помиляється в цьому стані. Оцінюйте за знімком.';

function withQuality(d: StudyDetail): StudyDetail {
  const preds = predictions({ Pneumonia: 0.85, 'Pleural Effusion': 0.9 }).map((p) => ({
    ...p,
    low_accuracy: p.name_en === 'Pneumonia',
    auroc: p.name_en === 'Pneumonia' ? 0.7237 : 0.89,
    auroc_source: p.name_en === 'Pneumonia' ? ('mimic_test' as const) : ('chexpert_radiologists' as const),
  }));
  return { ...d, analysis: { ...d.analysis!, predictions: preds } };
}

describe('картка: позначка «низька точність моделі»', () => {
  it('лише для станів з low_accuracy, з підказкою для читача екрана', async () => {
    renderStudy(withQuality(detail()));
    const list = await screen.findByRole('region', { name: 'Стани' });
    const marks = within(list).getAllByTestId('low-accuracy');
    expect(marks).toHaveLength(1);
    expect(within(list).getByTestId(`condition-${11}`)).toContainElement(marks[0]);
    expect(marks[0]).toHaveTextContent('низька точність');
    expect(marks[0]).toHaveTextContent(HINT);
  });
});

const truth: DemoTruth = {
  file: '00012345_002.png',
  labels: ['Effusion', 'Infiltration'],
  unmapped: ['Infiltration'],
  rows: [
    {
      name_en: 'Atelectasis',
      truth: false,
      level: 'unlikely',
      probability: 0.1,
      outcome: 'negative',
    },
    {
      name_en: 'Pleural Effusion',
      truth: true,
      level: 'likely',
      probability: 0.9,
      outcome: 'hit',
    },
    {
      name_en: 'Pneumothorax',
      truth: false,
      level: 'possible',
      probability: 0.3,
      outcome: 'false_alarm',
    },
    {
      name_en: 'Edema',
      truth: true,
      level: 'unlikely',
      probability: 0.1,
      outcome: 'miss',
    },
  ],
  counts: { hit: 1, miss: 1, false_alarm: 1, false_alarm_likely: 0 },
};

describe('картка: «Мітки NIH (демо)»', () => {
  it('без demoTruth (DEMO_SHOW_TRUTH вимкнено) панелі немає', async () => {
    renderStudy(detail());
    await screen.findByRole('region', { name: 'Стани' });
    expect(screen.queryByTestId('demo-truth')).not.toBeInTheDocument();
  });

  it('з demoTruth: мітки NIH, влучання / пропуск / хибна тривога, без «негативних» рядків', async () => {
    renderStudy({ ...detail(), demoTruth: truth });
    const panel = await screen.findByRole('region', { name: 'Мітки NIH (демо)' });
    expect(panel).toHaveTextContent('00012345_002.png');
    expect(panel).toHaveTextContent('NIH: Effusion, Infiltration');
    expect(panel).toHaveTextContent('поза станами системи: Infiltration');
    expect(within(panel).getByText('Плевральний випіт: система: ймовірно, NIH: є')).toBeInTheDocument();
    expect(within(panel).getByText('влучання')).toBeInTheDocument();
    expect(within(panel).getByText('пропуск')).toBeInTheDocument();
    expect(within(panel).getByText('хибна тривога')).toBeInTheDocument();
    expect(panel).not.toHaveTextContent('Ателектаз');
  });
});
