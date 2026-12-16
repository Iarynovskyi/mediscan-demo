import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import type { Upload, UploadConfig } from '../api/types';
import i18n from '../i18n';
import { localDate } from '../lib/draft';
import { rectFrom, rememberIds, rotatedSize, storedIds } from '../lib/photo';
import { detail, me, review } from '../test/fixtures';
import { calls, mockFetch, renderUi } from '../test/render';
import { MobilePage } from './MobilePage';
import { SentPage } from './SentPage';
import { StudyPage } from './StudyPage';
import { UploadPage } from './UploadPage';
import { UploadViewPage } from './UploadViewPage';

const tech = () => me({ login: 'lab1', roles: ['technician'] });

const CONFIG: UploadConfig = {
  mobileUrl: 'https://mediscan-demo-api.onrender.com/m',
  mobileReachable: true,
  https: true,
  maxUploadMb: 1,
  uploadsPerHour: 20,
  uploadsLeft: 17,
  retentionDays: 7,
};

function upload(over: Partial<Upload> = {}): Upload {
  return {
    id: 'up-1',
    createdAt: new Date().toISOString(),
    kind: 'jpeg',
    kindLabel: 'JPEG',
    device: 'desktop',
    sizeBytes: 3_200_000,
    patientCode: 'П-0201',
    studyId: 's-1',
    numberLabel: '№0398',
    stage: 'done',
    stageReason: null,
    warnings: [],
    risk: null,
    viewPosition: 'PA',
    viewCode: 'PA',
    error: null,
    ...over,
  };
}

const formOf = (fn: ReturnType<typeof mockFetch>) => {
  const c = calls(fn, 'POST', '/api/uploads');
  return c.map(([, init]) => (init as RequestInit).body as FormData);
};

const PNG = (name = 'chest.png', size = 3) => new File([new Uint8Array(size)], name, { type: 'image/png' });

function renderUpload(routes: Record<string, unknown> = {}, who = tech()) {
  const fn = mockFetch(
    {
      '/api/uploads/config': CONFIG,
      '/api/uploads': [],
      '/api/patients': [],
      '/api/drafts': [],
      'POST /api/handoff': {
        id: 'h1',
        token: 'T'.repeat(43),
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      },
      '/api/handoff/h1': { id: 'h1', state: 'waiting', expiresAt: '', device: null, connectedAt: null },
      ...routes,
    },
    { me: who },
  );
  renderUi(
    <Routes>
      <Route path="/upload" element={<UploadPage />} />
      <Route path="/uploads" element={<SentPage />} />
    </Routes>,
    { route: '/upload', me: who },
  );
  return fn;
}

const ok = (id: string, over: Partial<Upload> = {}) => ({
  status: 200,
  body: { items: [{ index: 0, ok: true, upload: upload({ id, studyId: `s-${id}`, ...over }), error: null }] },
});

describe('сторінка «Завантаження»: чернетки', () => {
  it('вікно «Сфотографувати телефоном»: інструкція у 2 кроки, запасний шлях через /m', async () => {
    renderUpload();
    await userEvent.click(await screen.findByRole('button', { name: 'Сфотографувати телефоном' }));
    const modal = await screen.findByTestId('phone-camera-modal');
    expect(await within(modal).findByText('Відскануйте QR-код камерою телефона.')).toBeInTheDocument();
    expect(modal).toHaveTextContent('Телефон відкриє камеру без логіна й пароля');
    expect(within(modal).getByTestId('mobile-url')).toHaveTextContent(`${window.location.origin}/m`);
    expect(modal).not.toHaveTextContent('onrender.com');
    expect(screen.getByText('Як сфотографувати екран')).toBeInTheDocument();
  });

  it('сторінка відкрита на localhost: у вікні попередження, що телефон не відкриє адресу', async () => {
    renderUpload();
    await userEvent.click(await screen.findByTestId('phone-camera-button'));
    expect(await screen.findByText('Телефон цю адресу не відкриє')).toBeInTheDocument();
  });

  it('вибрані файли стають чернетками; без «Відправити» на сервер нічого не йде', async () => {
    const user = userEvent.setup();
    const fn = renderUpload();
    await screen.findByTestId('demo-limits');
    await user.upload(screen.getByTestId('file-input'), [PNG('a.png'), PNG('b.png')]);
    const cards = await screen.findAllByTestId('draft-card');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByTestId('draft-state')).toHaveTextContent('чернетка');
    expect(within(cards[0]).getByLabelText('Дата знімка')).toHaveValue(localDate());
    expect(within(cards[0]).getByTestId('privacy-hint')).toHaveTextContent(
      'Не вводьте справжні персональні дані пацієнтів: це публічне демо.',
    );
    expect(screen.getByTestId('submit-drafts')).toHaveTextContent('Відправити на аналіз (2)');
    await user.click(within(cards[1]).getByRole('button', { name: 'Повернути на 90°' }));
    expect(within(screen.getAllByTestId('draft-card')[1]).getByTestId('draft-thumb')).toHaveAttribute(
      'data-rotation',
      '90',
    );
    await user.click(within(cards[0]).getByRole('button', { name: 'Видалити чернетку' }));
    expect(screen.getAllByTestId('draft-card')).toHaveLength(1);
    expect(calls(fn, 'POST', '/api/uploads')).toHaveLength(0);
  });

  it('валідація: пацієнт обов’язковий, рік і дата з підказками біля полів; із помилками не відправляє', async () => {
    const user = userEvent.setup();
    const fn = renderUpload();
    await screen.findByTestId('demo-limits');
    await user.upload(screen.getByTestId('file-input'), PNG());
    const card = await screen.findByTestId('draft-card');
    await user.click(screen.getByTestId('submit-drafts'));
    expect(within(card).getByText('Вкажіть пацієнта: номер П-0042 або ПІБ')).toBeInTheDocument();
    expect(screen.getByTestId('submit-bar')).toHaveTextContent('Виправте помилки в 1 картці');
    await user.type(within(card).getByTestId('patient-input'), 'П-42x');
    expect(within(card).getByText('Номер пацієнта має вигляд П-0042')).toBeInTheDocument();
    await user.clear(within(card).getByTestId('patient-input'));
    await user.type(within(card).getByTestId('patient-input'), 'Тест Пацієнт');
    await user.type(within(card).getByLabelText('Рік народження'), '1850');
    expect(within(card).getByText(`Рік від 1900 до ${new Date().getFullYear()}`)).toBeInTheDocument();
    await user.clear(within(card).getByLabelText('Рік народження'));
    const date = within(card).getByLabelText('Дата знімка');
    await user.clear(date);
    await user.type(date, '2999-01-01');
    expect(within(card).getByText('Дата не може бути в майбутньому')).toBeInTheDocument();
    await user.click(screen.getByTestId('submit-drafts'));
    expect(calls(fn, 'POST', '/api/uploads')).toHaveLength(0);
  });

  it('«Заповнити для всіх», поля й проєкція йдуть у запит; прогрес по картках; перехід на список відправлених', async () => {
    const user = userEvent.setup();
    let n = 0;
    let sent: Upload[] = [];
    const fn = renderUpload({
      '/api/uploads': () => ({ status: 200, body: sent }),
      '/api/patients': [
        { code: 'П-0201', studies: 2, lastStudyAt: null, sex: null, birthYear: null, matchedBy: 'code' },
      ],
      'POST /api/uploads': () => {
        const r = ok(`up-${++n}`, { stage: 'analyzing' });
        sent = [...sent, r.body.items[0].upload];
        return r;
      },
    });
    await screen.findByTestId('demo-limits');
    await user.upload(screen.getByTestId('file-input'), [PNG('a.png'), PNG('b.png')]);
    const [first] = await screen.findAllByTestId('draft-card');
    await user.type(within(first).getByTestId('patient-input'), 'П-0201');
    await user.click(within(first).getByRole('radio', { name: 'Ж' }));
    await user.type(within(first).getByLabelText('Рік народження'), '1961');
    await user.click(within(first).getByRole('radio', { name: 'PA' }));
    await user.type(within(first).getByLabelText('Примітка'), 'контроль після лікування');
    await user.click(within(first).getByRole('button', { name: 'Заповнити для всіх (цей пацієнт)' }));
    const second = screen.getAllByTestId('draft-card')[1];
    expect(within(second).getByTestId('patient-input')).toHaveValue('П-0201');
    expect(within(second).getByLabelText('Рік народження')).toHaveValue('1961');
    await user.click(screen.getByTestId('submit-drafts'));
    expect(await screen.findByRole('heading', { name: 'Відправлені знімки' })).toBeInTheDocument();
    const forms = formOf(fn);
    expect(forms).toHaveLength(2);
    expect(Object.fromEntries([...forms[0].entries()].filter(([k]) => k !== 'files'))).toEqual({
      patientCode: 'П-0201',
      sex: 'F',
      birthYear: '1961',
      studyDate: localDate(),
      note: 'контроль після лікування',
      view: 'PA',
      device: 'desktop',
    });
    expect(forms[1].get('view')).toBe('auto');
    expect(forms[1].get('note')).toBeNull();
    expect(screen.getByText('Щойно відправлено 2 знімки, вони вгорі списку.')).toBeInTheDocument();
    const rows = await screen.findAllByTestId('upload-row');
    expect(rows.filter((r) => r.dataset.fresh)).toHaveLength(2);
  });

  it('ПІБ: точний пошук POST /lookup (не в URL), знайдений пацієнт підставляє рік; у запит іде patientName', async () => {
    const user = userEvent.setup();
    const fn = renderUpload({
      'POST /api/patients/lookup': () => ({
        status: 200,
        body: [
          { code: 'П-0042', studies: 3, lastStudyAt: null, sex: 'M', birthYear: 1950, matchedBy: 'name' },
        ],
      }),
      'POST /api/uploads': () => ok('up-n'),
    });
    await screen.findByTestId('demo-limits');
    await user.upload(screen.getByTestId('file-input'), PNG());
    const card = await screen.findByTestId('draft-card');
    await user.type(within(card).getByTestId('patient-input'), 'Тест Пацієнт');
    expect(await within(card).findByText('Знайдено пацієнта П-0042: досліджень 3')).toBeInTheDocument();
    expect(within(card).getByLabelText('Рік народження')).toHaveValue('1950');
    const lookup = calls(fn, 'POST', '/api/patients/lookup');
    expect(JSON.parse(String((lookup.at(-1)![1] as RequestInit).body))).toEqual({ name: 'Тест Пацієнт' });
    expect(fn.mock.calls.some(([u]) => String(u).includes('Тест'))).toBe(false);
    await user.click(screen.getByTestId('submit-drafts'));
    await waitFor(() => expect(formOf(fn)).toHaveLength(1));
    expect(formOf(fn)[0].get('patientName')).toBe('Тест Пацієнт');
    expect(formOf(fn)[0].get('patientCode')).toBeNull();
    expect(formOf(fn)[0].get('sex')).toBe('M');
  });

  it('завеликий файл: помилка на картці одразу, відправка заблокована', async () => {
    const user = userEvent.setup();
    const fn = renderUpload();
    await screen.findByTestId('demo-limits');
    await user.upload(screen.getByTestId('file-input'), PNG('big.png', 1024 * 1024 + 1));
    expect(await screen.findByTestId('draft-error')).toHaveTextContent('Файл завеликий для демо');
    await user.type(screen.getByTestId('patient-input'), 'П-1');
    await user.click(screen.getByTestId('submit-drafts'));
    expect(formOf(fn)).toHaveLength(0);
  });

  it.each([
    [
      'uk',
      { code: 'UPLOAD_RATE_LIMITED', params: { max: 20, left: 0 } },
      'Ліміт демо: не більше 20 знімків на годину. Спробуйте пізніше.',
    ],
    [
      'uk',
      { code: 'DEMO_FULL', params: { max: 300 } },
      'Демо заповнене: зберігається не більше 300 досліджень.',
    ],
    [
      'en',
      { code: 'UPLOAD_RATE_LIMITED', params: { max: 20, left: 0 } },
      'Demo limit: at most 20 images per hour.',
    ],
    ['en', { code: 'DEMO_FULL', params: { max: 300 } }, 'The demo is full: it keeps at most 300 studies.'],
  ] as const)(
    '429 (%s, %o): повідомлення на картці, решта лишається чернетками',
    async (lang, body, text) => {
      await i18n.changeLanguage(lang);
      const user = userEvent.setup();
      const fn = renderUpload(
        {
          'POST /api/uploads': () => ({ status: 429, body: { statusCode: 429, message: 'limit', ...body } }),
        },
        me({ locale: lang, roles: ['technician'] }),
      );
      await screen.findByTestId('demo-limits');
      await user.upload(screen.getByTestId('file-input'), [PNG('a.png'), PNG('b.png')]);
      for (const input of screen.getAllByTestId('patient-input')) await user.type(input, 'P-1');
      await user.click(screen.getByTestId('submit-drafts'));
      const err = await screen.findByTestId('draft-error');
      expect(err).toHaveTextContent(text);
      expect(screen.getAllByTestId('draft-card')[1]).toHaveAttribute('data-state', 'draft');
      expect(formOf(fn)).toHaveLength(1);
      expect(screen.getByTestId('send-result')).toHaveTextContent(text);
    },
  );

  it('ліміт демо видно до завантаження; приймаються лише JPEG / PNG', async () => {
    renderUpload();
    expect(await screen.findByTestId('demo-limits')).toHaveTextContent(
      'Ліміт демо: ще 17 з 20 знімків цієї години. Завантажені знімки видаляються через 7 дн.',
    );
    expect(screen.getByTestId('file-input')).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,.jpg,.jpeg,.png',
    );
    expect(screen.queryByText(/DICOM/)).not.toBeInTheDocument();
  });
});

describe('відправлені знімки', () => {
  it('лаборант бачить свої дослідження зі статусом, без результатів моделі', async () => {
    mockFetch(
      {
        '/api/uploads': [
          upload({
            id: 'up-2',
            stage: 'unreliable',
            stageReason: {
              code: 'low_contrast',
              severity: 'severe',
              params: { std: '0.04' },
              message: 'Low contrast.',
            },
            warnings: [{ code: 'low_contrast', severity: 'severe', message: 'Низький контраст.' }],
          }),
          upload(),
        ],
      },
      { me: tech() },
    );
    renderUi(<SentPage />, { me: tech(), route: '/uploads?batch=up-1' });
    const rows = await screen.findAllByTestId('upload-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute('data-fresh', 'true');
    expect(within(rows[1]).getByTestId('upload-status')).toHaveTextContent(/^Ненадійний$/);
    expect(within(rows[1]).getByTestId('upload-reason')).toHaveTextContent(
      'Дуже низький контраст (std 0.04)',
    );
    expect(within(rows[0]).getByRole('link', { name: 'Переглянути знімок' })).toHaveAttribute(
      'href',
      '/uploads/up-1',
    );
    expect(screen.queryByRole('link', { name: 'Відкрити' })).not.toBeInTheDocument();
  });

  it('лікар: «Відкрити» веде на картку дослідження', async () => {
    mockFetch({ '/api/uploads': [upload({ id: 'up-9', stage: 'done', risk: 'high' })] });
    renderUi(<SentPage />, { route: '/uploads' });
    const row = await screen.findByTestId('upload-row');
    expect(within(row).getByText('Готово · першочергово')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Відкрити' })).toHaveAttribute('href', '/studies/s-1');
  });
});

describe('перегляд свого знімка', () => {
  it('лаборант: знімок, стан і якість, без результатів моделі', async () => {
    mockFetch(
      {
        '/api/uploads/up-1': upload({
          stage: 'unreliable',
          warnings: [{ code: 'not_xray', severity: 'severe', message: 'Схоже, це не рентгенограма.' }],
        }),
      },
      { me: tech() },
    );
    renderUi(
      <Routes>
        <Route path="/uploads/:id" element={<UploadViewPage />} />
      </Routes>,
      { route: '/uploads/up-1', me: tech() },
    );
    expect(await screen.findByText(/Знімок · пацієнт П-0201 · дослідження №0398/)).toBeInTheDocument();
    expect(screen.getByTestId('quality-alert')).toHaveTextContent(
      'Схоже, це не рентгенограма (фото, документ або інше зображення), перезніміть.',
    );
    expect(screen.getByRole('img', { name: /Завантажений знімок/ }).querySelector('img')).toHaveAttribute(
      'src',
      '/api/uploads/up-1/image',
    );
    expect(screen.queryByText(/Теплова карта/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /картку дослідження/ })).not.toBeInTheDocument();
  });

  it('чужий знімок: 404 і пояснення', async () => {
    mockFetch({}, { me: tech() });
    renderUi(
      <Routes>
        <Route path="/uploads/:id" element={<UploadViewPage />} />
      </Routes>,
      { route: '/uploads/other', me: tech() },
    );
    expect(await screen.findByText('Знімок не знайдено')).toBeInTheDocument();
    expect(screen.getByText(/лише знімки, які ви завантажили самі/)).toBeInTheDocument();
  });
});

describe('мобільна сторінка /m', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 120, height: 90, close: () => {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb) {
      cb(new Blob(['jpeg'], { type: 'image/jpeg' }));
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('камера й галерея, «Надіслано з цього телефона», лише id з цього телефона', async () => {
    rememberIds(['up-m1']);
    mockFetch(
      {
        '/api/uploads/config': CONFIG,
        '/api/uploads': [
          upload({
            id: 'up-m1',
            device: 'mobile',
            stage: 'unreliable',
            stageReason: { code: 'blurry', severity: 'severe', params: { lap: '12.3' }, message: 'Blurry.' },
          }),
          upload({ id: 'up-other', device: 'mobile' }),
        ],
      },
      { me: tech() },
    );
    renderUi(<MobilePage />, { me: tech() });
    expect(screen.getByRole('button', { name: /Зробити фото/ })).toBeInTheDocument();
    expect(screen.queryByTestId('mobile-form')).not.toBeInTheDocument();
    expect(screen.getByTestId('camera-input')).toHaveAttribute('capture', 'environment');
    expect(screen.getByTestId('camera-input')).toHaveAttribute('accept', 'image/*');
    expect(screen.getByTestId('gallery-input')).not.toHaveAttribute('capture');
    const rows = await screen.findAllByTestId('mobile-upload');
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByTestId('mobile-upload-number')).toHaveTextContent('П-0201 · №0398');
    expect(within(rows[0]).getByTestId('mobile-upload-number')).toHaveStyle({ whiteSpace: 'nowrap' });
    expect(within(rows[0]).getByTestId('upload-status')).toHaveTextContent(/^Перезняти$/);
    const reason = within(rows[0]).getByTestId('upload-reason');
    expect(reason).toHaveTextContent('Знімок сильно розмитий');
    expect(reason).toHaveStyle({ whiteSpace: 'normal', overflowWrap: 'anywhere' });
  });

  it('фото -> прев’ю -> пацієнт і проєкція -> «Відправити»; без пацієнта не відправляє; «Перезняти» відкриває камеру', async () => {
    const user = userEvent.setup();
    const fn = mockFetch(
      {
        '/api/uploads/config': CONFIG,
        '/api/uploads': [],
        '/api/patients': [],
        'POST /api/uploads': () => ok('up-m2', { device: 'mobile' }),
      },
      { me: tech() },
    );
    renderUi(<MobilePage />, { me: tech() });
    await user.upload(screen.getByTestId('camera-input'), new File(['jpg'], 'p.jpg', { type: 'image/jpeg' }));
    const form = await screen.findByTestId('mobile-form');
    expect(screen.getByTestId('photo-preview')).toBeInTheDocument();
    expect(within(form).getByTestId('privacy-hint')).toBeInTheDocument();
    const click = vi.spyOn(screen.getByTestId('camera-input'), 'click');
    await user.click(screen.getByTestId('mobile-retake'));
    expect(click).toHaveBeenCalled();
    await user.click(screen.getByTestId('mobile-send'));
    expect(await within(form).findByText('Вкажіть пацієнта: номер П-0042 або ПІБ')).toBeInTheDocument();
    expect(formOf(fn)).toHaveLength(0);
    await user.type(within(form).getByTestId('patient-input'), 'П-0201');
    await user.click(within(form).getByRole('radio', { name: 'AP' }));
    await user.click(screen.getByTestId('mobile-send'));
    await waitFor(() => expect(formOf(fn)).toHaveLength(1));
    expect(formOf(fn)[0].get('patientCode')).toBe('П-0201');
    expect(formOf(fn)[0].get('view')).toBe('AP');
    expect(formOf(fn)[0].get('device')).toBe('mobile');
    await waitFor(() => expect(screen.queryByTestId('mobile-form')).not.toBeInTheDocument());
    expect(storedIds()).toContain('up-m2');
  });
});

describe('обробка фото', () => {
  it('поворот міняє сторони; рамка з двох точок у межах 0..1; дрібний дотик, не рамка', () => {
    expect(rotatedSize(4000, 3000, 90)).toEqual({ w: 3000, h: 4000 });
    expect(rotatedSize(4000, 3000, 180)).toEqual({ w: 4000, h: 3000 });
    expect(rectFrom({ x: 0.8, y: 0.9 }, { x: 0.2, y: -0.1 })).toEqual({
      x: 0.2,
      y: 0,
      w: 0.6000000000000001,
      h: 0.9,
    });
    expect(rectFrom({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.52 })).toBeNull();
  });

  it('id надісланих з телефона запам’ятовуються (без даних пацієнта)', () => {
    localStorage.clear();
    rememberIds(['a', 'b']);
    rememberIds(['c', 'a']);
    expect(storedIds()).toEqual(['c', 'a', 'b']);
  });
});

describe('картка: нові знімки й історія', () => {
  it('позначка «Після підтвердження надійшли нові знімки», повторний аналіз, примітка до шаблону, без PACS', async () => {
    const d = detail({
      status: 'reviewed',
      review: review({ confirmed: { login: 'radiolog1', at: new Date().toISOString() }, editable: false }),
      newImagesAfterReview: { count: 2, at: '2026-11-12T08:15:00Z' },
      analysisHistory: [
        {
          createdAt: '2026-11-12T07:00:00Z',
          reason: 'initial',
          viewPosition: 'LL',
          modelVersion: 'm',
          current: false,
        },
        {
          createdAt: '2026-11-12T07:10:00Z',
          reason: 'better_view',
          viewPosition: 'PA',
          modelVersion: 'm',
          current: true,
        },
      ],
    });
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
    const banner = await screen.findByTestId('new-images-banner');
    expect(banner).toHaveTextContent('Після підтвердження надійшли нові знімки (2,');
    expect(banner).toHaveTextContent('Статус не змінено');
    const note = screen.getByTestId('history-note');
    expect(note).toHaveTextContent('Повторний аналіз: надійшла краща проєкція (бічна → PA)');
    expect(note).not.toHaveTextContent('PACS');
    expect(screen.queryByRole('button', { name: 'Відкрити в OHIF' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('summary-note')).toBeNull();
    expect(document.body).not.toHaveTextContent('Шаблон висновку сформовано автоматично');
  });
});
