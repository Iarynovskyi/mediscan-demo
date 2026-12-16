import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import { RiskBadge } from '../components/badges';
import { ModelText } from '../components/study/Conclusion';
import { detail, item, me, summary } from '../test/fixtures';
import { mockFetch, renderUi } from '../test/render';
import { defaultClass, StudyPage } from './StudyPage';
import { findingsText, WorklistPage } from './WorklistPage';

const DISCLAIMER = /Не є медичним виробом|Рішення приймає лікар/;

afterEach(() => vi.unstubAllGlobals());

describe('RiskBadge', () => {
  it.each([
    ['high', 'done', 'Першочергово'],
    ['mid', 'done', 'Переглянути'],
    ['low', 'done', 'Можна відкласти'],
    [null, 'analyzing', 'Аналіз…'],
    [null, 'received', 'Аналіз…'],
    ['mid', 'unreliable', 'Ненадійний знімок'],
    [null, 'failed', 'Без оцінки'],
  ] as const)('%s / %s -> %s', (risk, status, text) => {
    renderUi(<RiskBadge risk={risk} status={status} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe('findingsText', () => {
  it('знахідки з рівнями; без знахідок; в обробці; ненадійний', () => {
    expect(
      findingsText(
        item({
          findings: [
            { name_en: 'Pneumothorax', level: 'likely', probability: 0.9 },
            {
              name_en: 'Pleural Effusion',
              level: 'possible',
              probability: 0.6,
            },
          ],
        }),
      ),
    ).toBe('Пневмоторакс (ймовірно), плевральний випіт (можливо)');
    expect(findingsText(item({ findings: [], risk: 'low' }))).toBe('Без значущих знахідок');
    expect(findingsText(item({ findings: [], risk: 'mid' }))).toBe(
      'Явних знахідок немає, але норма не підтверджена',
    );
    expect(findingsText(item({ status: 'analyzing' }))).toBe('Аналіз триває…');
    expect(
      findingsText(
        item({
          status: 'unreliable',
          warnings: [
            { code: 'not_frontal', severity: 'severe', message: 'Схоже, це не фронтальна проєкція.' },
          ],
        }),
      ),
    ).toBe(
      'Схоже, це не фронтальна (PA/AP) рентгенограма грудної клітки (бічна проєкція або інше зображення): результату не показано',
    );
  });
});

describe('пацієнт: введене лаборантом ім’я, внутрішній номер дрібно', () => {
  it('робочий список і пошук за ім’ям', async () => {
    const fetch = mockFetch({
      '/api/studies': { items: [item({ patientName: 'Іваненко Петро' })], total: 1, page: 1, pageSize: 50 },
      '/api/studies/summary': summary,
    });
    renderUi(<WorklistPage live="live" />);
    const row = await screen.findByRole('row', { name: 'Іваненко Петро (П-0003) №0006' });
    expect(within(row).getByTestId('patient-code')).toHaveTextContent('П-0003');
    await userEvent.type(screen.getByRole('textbox', { name: /ім’ям пацієнта/ }), 'Іваненко');
    await waitFor(() =>
      expect(fetch.mock.calls.some(([u]) => decodeURIComponent(String(u)).includes('search=Іваненко'))).toBe(
        true,
      ),
    );
  });

  it('заголовок картки: ім’я, код поруч; демо-знімок без імені: лише код', async () => {
    const d = detail({ patientName: 'Іваненко Петро' });
    mockFetch({
      [`/api/studies/${d.id}`]: d,
      [`POST /api/studies/${d.id}/lock`]: d.review,
      [`DELETE /api/studies/${d.id}/lock`]: () => ({ status: 204 }),
    });
    renderUi(
      <Routes>
        <Route path="/studies/:id" element={<StudyPage />} />
      </Routes>,
      { route: `/studies/${d.id}` },
    );
    const h1 = await screen.findByRole('heading', { level: 1, name: 'Іваненко Петро' });
    expect(h1).not.toHaveTextContent('П-0003');
    expect(screen.getByTestId('patient-code')).toHaveTextContent('П-0003');
    expect(screen.getByTestId('study-meta')).toHaveTextContent('№0006');
  });
});

describe('WorklistPage', () => {
  it('показує рядки, лічильники черг і ризиків, дисклеймер; фільтр ризику змінює запит', async () => {
    const rows = [
      item(),
      item({
        id: 'a',
        numberLabel: '№0007',
        status: 'analyzing',
        risk: null,
        triage: null,
        findings: [],
      }),
    ];
    const fetch = mockFetch({
      '/api/studies': { items: rows, total: 2, page: 1, pageSize: 50 },
      '/api/studies/summary': summary,
    });
    renderUi(<WorklistPage live="live" />);
    expect(await screen.findByText('П-0003 · №0006')).toBeInTheDocument();
    expect(screen.getByText('Аналіз триває…')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Основна черга · 3' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Ненадійні знімки · 1' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(DISCLAIMER);
    const score = screen.getAllByTestId('triage-score')[0];
    expect(score).toHaveTextContent(/^бал 0,96$/);
    expect(screen.getAllByTestId('score-hint')).toHaveLength(1);
    expect(screen.getByTestId('score-hint')).toHaveAccessibleName(/1 - P\(без патологій\)/);
    expect(screen.queryByText(/^ризик 0\./)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Першочергово · 1' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('risk=high'))).toBe(true));
    await userEvent.click(screen.getByRole('tab', { name: 'Ненадійні знімки · 1' }));
    await waitFor(() =>
      expect(fetch.mock.calls.some(([u]) => String(u).includes('queue=unreliable'))).toBe(true),
    );
    expect(screen.getByText(/Погана якість або це не рентгенограма/)).toBeInTheDocument();
  });

  it('«Сховати переглянуті» змінює запит; медіана до перегляду; ручне завантаження: посилання на /upload', async () => {
    window.localStorage.clear();
    const fetch = mockFetch({
      '/api/studies': { items: [], total: 0, page: 1, pageSize: 50 },
      '/api/studies/summary': summary,
    });
    renderUi(<WorklistPage live="live" />);
    expect(await screen.findByText(/Досліджень поки немає/)).toBeInTheDocument();
    expect(screen.getByText('Медіана до перегляду (першочергові)')).toBeInTheDocument();
    expect(await screen.findByText('7 хв')).toBeInTheDocument();
    expect(screen.getByText('Першочергово, не переглянуто')).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Сховати переглянуті'));
    await waitFor(() =>
      expect(fetch.mock.calls.some(([u]) => String(u).includes('hideReviewed=true'))).toBe(true),
    );
    expect(screen.getByRole('link', { name: /Завантажити вручну/ })).toHaveAttribute('href', '/upload');
  });

  it('статуси «В роботі · логін» і «Переглянуто»', async () => {
    mockFetch({
      '/api/studies': {
        items: [
          item({
            lock: { login: 'ivanenko', until: new Date().toISOString() },
          }),
          item({
            id: 'r',
            numberLabel: '№0009',
            status: 'reviewed',
            reviewed: true,
            reviewedBy: 'petrenko',
          }),
        ],
        total: 2,
        page: 1,
        pageSize: 50,
      },
      '/api/studies/summary': summary,
    });
    renderUi(<WorklistPage live="live" />);
    const locked = await screen.findByText('В роботі · ivanenko');
    expect(locked).toHaveAttribute('data-status', 'locked');
    expect(screen.getByText('Переглянуто')).toHaveAttribute('data-status', 'reviewed');
    expect(screen.getByText('petrenko')).toBeInTheDocument();
  });

  it('лаборант бачить лише статуси: без ризику, знахідок і переходу в картку', async () => {
    mockFetch(
      {
        '/api/studies': {
          items: [item({ risk: null, triage: null, findings: [] })],
          total: 1,
          page: 1,
          pageSize: 50,
        },
        '/api/studies/summary': { ...summary, byRisk: null, medianToReviewHighMin: null },
      },
      { me: me({ login: 'lab1', roles: ['technician'] }) },
    );
    renderUi(<WorklistPage live="live" />, {
      me: me({ login: 'lab1', roles: ['technician'] }),
    });
    expect(await screen.findByText('П-0003 · №0006')).toBeInTheDocument();
    expect(screen.queryByText('Ризик')).not.toBeInTheDocument();
    expect(screen.queryByText('Основні знахідки')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Першочергово/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Відкрити')).not.toBeInTheDocument();
    expect(screen.getByText('Переглянуто лікарями за 24 год')).toBeInTheDocument();
  });
});

describe('StudyPage', () => {
  function renderStudy(d = detail()) {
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

  it('шапка в один рядок; «Чому» одним реченням; вкладки «Стани» | «Динаміка» | «Висновок»', async () => {
    renderStudy(
      detail({
        riskReason: {
          risk: 'high',
          deferrableScore: false,
          highProbability: 0.7,
          criticalLikely: [{ name_en: 'Pneumothorax', probability: 0.81, hidden: false }],
          strong: [],
          criticalPossible: [],
          likelyNonCritical: [],
        },
      }),
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'П-0003' })).toBeInTheDocument();
    expect(screen.getByTestId('study-meta')).toHaveTextContent(/№0006.*PA/);
    expect(screen.getByRole('link', { name: '← Список' })).toHaveAttribute('href', '/');
    expect(screen.getByTestId('study-risk')).toHaveTextContent('Першочергово');
    const triage = screen.getByRole('region', { name: 'Сортування' });
    expect(within(triage).getByText('Чому «Першочергово»')).toBeInTheDocument();
    expect(within(triage).getByTestId('risk-short')).toHaveTextContent(/^Пневмоторакс 81%\.$/);
    expect(within(triage).queryByRole('button')).toBeNull();
    expect(triage).not.toHaveTextContent(/поріг|бал|чутливість/i);

    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Стани', 'Динаміка1', 'Висновок']);
    expect(screen.getByRole('tab', { name: 'Стани' })).toHaveAttribute('aria-selected', 'true');
    const states = screen.getByRole('region', { name: 'Стани' });
    expect(within(states).getAllByTestId(/^condition-/)).toHaveLength(14);
    expect(within(states).queryByText(/Показати/)).toBeNull();

    await userEvent.click(screen.getByRole('tab', { name: /Динаміка/ }));
    const dyn = screen.getByRole('region', { name: 'Динаміка' });
    expect(within(dyn).getByTestId('dynamics-warning')).toHaveTextContent('Різні проєкції (AP → PA)');
    expect(within(dyn).getByText('не порівнюється')).toBeInTheDocument();
    expect(within(dyn).getByText('посилилось')).toBeInTheDocument();
    expect(within(dyn).queryByText('Лише зміни')).toBeNull();
    expect(within(dyn).getAllByRole('row').length).toBeGreaterThan(2);

    await userEvent.click(screen.getByRole('tab', { name: 'Висновок' }));
    expect(screen.getByRole('region', { name: 'Висновок' })).toBeInTheDocument();
    expect(screen.queryByText(/Початковий текст: шаблон/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Підтвердити висновок' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'PDF' })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(DISCLAIMER);
    expect(document.body).not.toHaveTextContent(/run_0|пороги f1|модель/);
  });

  it('вибрана вкладка запам’ятовується між дослідженнями; без попереднього знімка «Динаміка» неактивна', async () => {
    const first = renderStudy();
    await userEvent.click(await screen.findByRole('tab', { name: 'Висновок' }));
    first.unmount();
    renderStudy();
    expect(await screen.findByRole('tab', { name: 'Висновок' })).toHaveAttribute('aria-selected', 'true');
    cleanup();
    sessionStorage.setItem('ms-study-tab', 'dynamics');
    renderStudy(detail({ previous: null, dynamics: null }));
    const dyn = await screen.findByRole('tab', { name: 'Динаміка' });
    expect(dyn).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('tab', { name: 'Стани' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.hover(dyn);
    expect(await screen.findByText('Попередніх знімків немає')).toBeInTheDocument();
    await userEvent.click(dyn);
    expect(screen.getByRole('tab', { name: 'Стани' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Порівняти' })).toBeNull();
  });

  it('клік по рядку стану: карта цього стану; вибраний рядок позначено', async () => {
    renderStudy();
    const row = await screen.findByTestId('condition-0');
    await userEvent.click(within(row).getByRole('button', { name: /Показати теплову карту/ }));
    expect(row).toHaveAttribute('data-selected');
    expect(screen.getByTestId('heatmap-mask')).toHaveAttribute('src', expect.stringContaining('class=0'));
    expect(row.querySelector('.ms-cond-text')).toHaveAttribute('title');
  });

  it('відсоток з підказкою про калібровану ймовірність', async () => {
    renderStudy();
    const pcts = await screen.findAllByTestId('probability');
    await userEvent.hover(pcts[0]);
    expect((await screen.findAllByText(/^Калібрована ймовірність\./)).length).toBeGreaterThan(0);
  });

  it('до підтвердження, лише PDF-звіт системи; вкладка EN підсвічує суперечливі речення', async () => {
    renderStudy();
    expect(await screen.findByRole('button', { name: 'Підтвердити висновок' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(await screen.findByTestId('system-pdf-label')).toHaveTextContent('Висновок не підтверджено');
    expect(screen.getByTestId('system-pdf-uk')).toHaveAttribute(
      'href',
      expect.stringMatching(/\/system-report\.pdf\?(heatmap=\d+&)?lang=uk$/),
    );
    expect(screen.getByTestId('system-pdf-en')).toHaveTextContent('PDF системи: English');
    expect(screen.queryByTestId('pdf-uk')).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(screen.getAllByRole('button', { name: /^Згоден:/ })[0]).toBeEnabled();
    await userEvent.click(screen.getByRole('tab', { name: 'Висновок' }));
    await userEvent.click(screen.getByRole('tab', { name: /Чернетка моделі · 1/ }));
    const flagged = screen.getByText('No pneumothorax.');
    expect(flagged.tagName).toBe('MARK');
    expect(screen.getByText('Small left apical pneumothorax.').tagName).not.toBe('MARK');
  });

  it('«переглянути» без станів «можливо» / «ймовірно»: «норма не підтверджена» в блоці сортування', async () => {
    const d = detail({ risk: 'mid' });
    d.analysis!.predictions = d.analysis!.predictions.map((p) =>
      p.name_en === 'Support Devices' ? p : { ...p, probability: 0.1, level: 'unlikely', is_detected: false },
    );
    renderStudy(d);
    const triage = await screen.findByRole('region', { name: 'Сортування' });
    expect(within(triage).getByText('Явних знахідок немає, але норма не підтверджена.')).toBeInTheDocument();
  });

  it('теплова карта за замовчуванням: найімовірніша патологія (не пристрої і не «Без патологій»)', () => {
    expect(defaultClass(detail())).toBe(12);
  });

  it('теплова карта за замовчуванням, не загальна ознака, яку пояснює показана причина', () => {
    const d = detail();
    d.analysis!.predictions = d.analysis!.predictions.map((p) =>
      p.id === 12 ? { ...p, probability: 0.97, covered_by: ['Atelectasis'] } : p,
    );
    expect(defaultClass(d)).not.toBe(12);
  });

  it('лише «Без патологій»: замість теплової карти пояснення; «Без патологій» зеленим', async () => {
    const d = detail({ risk: 'low' });
    d.analysis!.predictions = d.analysis!.predictions.map((p) =>
      p.name_en === 'No Finding'
        ? { ...p, probability: 0.8, level: 'likely', is_detected: true }
        : { ...p, probability: 0.05, level: 'unlikely', is_detected: false, covered_by: [] },
    );
    expect(defaultClass(d)).toBeNull();
    renderStudy(d);
    expect(
      await screen.findByText('Знахідок з рівнем «можливо» або «ймовірно» немає, теплова карта не додана'),
    ).toBeInTheDocument();
    const row = screen.getByRole('button', { name: /^Без патологій/ });
    expect(within(row).getByText('ймовірно').getAttribute('style')).toContain('--ms-low-fg');
    expect(screen.getByTestId('risk-short')).toHaveTextContent('Ознак патології не знайдено.');
    await userEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(await screen.findByTestId('pdf-heatmap-label')).toHaveTextContent(
      'Без теплової карти: знахідок з рівнем «можливо» або «ймовірно» немає',
    );
  });

  it('помилка 404: зрозуміле повідомлення', async () => {
    mockFetch({});
    renderUi(
      <Routes>
        <Route path="/studies/:id" element={<StudyPage />} />
      </Routes>,
      { route: '/studies/00000000-0000-4000-8000-000000000000' },
    );
    expect(await screen.findByText('Дослідження не відкривається')).toBeInTheDocument();
  });
});

describe('ModelText', () => {
  it('позначені речення: <mark>, решта звичайний текст', () => {
    const r = detail().reportEn!;
    renderUi(<ModelText report={r} />);
    expect(screen.getByText('No pneumothorax.')).toHaveAttribute('data-flagged', 'true');
  });
});
