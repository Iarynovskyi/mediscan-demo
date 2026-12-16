import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import { me } from '../test/fixtures';
import { calls, mockFetch, renderUi } from '../test/render';
import { ConnectPage, resetConnectState } from './ConnectPage';
import { UploadPage } from './UploadPage';

const TOKEN = 'abcDEF0123456789_-abcDEF0123456789_-abcDEF0';
const tech = () => me({ login: 'lab1', roles: ['technician'] });
const CONFIG = {
  mobileUrl: 'https://x/m',
  mobileReachable: true,
  https: true,
  maxUploadMb: 1,
  uploadsPerHour: 20,
  uploadsLeft: 17,
  retentionDays: 7,
};
const code = (ms = 120_000) => ({
  id: 'h1',
  token: TOKEN,
  expiresAt: new Date(Date.now() + ms).toISOString(),
});
const status = (state: string, device: string | null = null) => ({
  id: 'h1',
  state,
  expiresAt: '',
  device,
  connectedAt: null,
});

function renderUpload(routes: Record<string, unknown>) {
  const fn = mockFetch(
    {
      '/api/uploads/config': CONFIG,
      '/api/uploads': [],
      '/api/patients': [],
      '/api/drafts': [],
      ...routes,
    },
    { me: tech() },
  );
  renderUi(
    <Routes>
      <Route path="/upload" element={<UploadPage />} />
    </Routes>,
    { route: '/upload', me: tech() },
  );
  return fn;
}

describe('комп’ютер: QR для телефона', () => {
  it('QR на /m/connect#код (код у фрагменті), таймер 2:00; підключення; «Відключити»; новий код лише за кнопкою', async () => {
    let state = 'waiting';
    const fn = renderUpload({
      'POST /api/handoff': code(),
      '/api/handoff/h1': () => ({ status: 200, body: status(state, 'iPhone · Safari') }),
      'DELETE /api/handoff/devices/h1': () => ({ status: 204 }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Сфотографувати телефоном' }));
    const modal = await screen.findByTestId('phone-camera-modal');
    const qr = await within(modal).findByTestId('qr-code');
    const url = `${window.location.origin}/m/connect#${TOKEN}`;
    expect(qr).toHaveAttribute('aria-label', `QR-код: ${url}`);
    expect(url.split('#')[0]).not.toContain(TOKEN);
    expect(within(modal).getByTestId('handoff-timer')).toHaveTextContent(/Код дійсний ще (2:00|1:59)/);
    expect(calls(fn, 'POST', '/api/handoff')).toHaveLength(1);

    state = 'connected';
    expect(await within(modal).findByTestId('handoff-connected', {}, { timeout: 4000 })).toHaveTextContent(
      'Телефон підключено',
    );
    expect(within(modal).getByText('iPhone · Safari')).toBeInTheDocument();
    await userEvent.click(within(modal).getByRole('button', { name: 'Відключити' }));
    expect(calls(fn, 'DELETE', '/api/handoff/devices/h1')).toHaveLength(1);
    expect(await within(modal).findByTestId('handoff-disconnected')).toHaveTextContent('Телефон відключено.');
    expect(calls(fn, 'POST', '/api/handoff')).toHaveLength(1);
    await userEvent.click(within(modal).getByRole('button', { name: 'Новий код' }));
    await waitFor(() => expect(calls(fn, 'POST', '/api/handoff')).toHaveLength(2));
  });

  it('код сплив: «Код застарів», новий не створюється сам', async () => {
    const fn = renderUpload({
      'POST /api/handoff': code(-1000),
      '/api/handoff/h1': status('expired'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Сфотографувати телефоном' }));
    expect(await screen.findByTestId('handoff-expired', {}, { timeout: 3000 })).toHaveTextContent(
      'Код застарів. Створіть новий.',
    );
    await new Promise((r) => setTimeout(r, 2500));
    expect(calls(fn, 'POST', '/api/handoff')).toHaveLength(1);
  });

  it('фото з телефона в тій самій черзі карток; «Відправити на аналіз» іде через чернетку, не новим завантаженням', async () => {
    const user = userEvent.setup();
    const fn = renderUpload({
      '/api/drafts': [
        { id: 'd1', createdAt: new Date().toISOString(), kind: 'jpeg', sizeBytes: 3, expiresAt: '' },
      ],
      '/api/drafts/d1/image': { x: 1 },
      'POST /api/drafts/d1/submit': {
        items: [{ index: 0, ok: true, upload: { id: 'u9', studyId: 's9' }, error: null }],
      },
    });
    const card = await screen.findByTestId('draft-card');
    expect(within(card).getByTestId('draft-from-phone')).toHaveTextContent('з телефона');
    await user.type(within(card).getByTestId('patient-input'), 'Тест Пацієнт');
    await user.click(screen.getByTestId('submit-drafts'));
    await waitFor(() => expect(calls(fn, 'POST', '/api/drafts/d1/submit')).toHaveLength(1));
    const body = calls(fn, 'POST', '/api/drafts/d1/submit')[0][1]!.body as FormData;
    expect(body.get('patientName')).toBe('Тест Пацієнт');
    expect(body.get('device')).toBe('mobile');
    expect(body.get('file')).toBeNull();
    expect(calls(fn, 'POST', '/api/uploads')).toHaveLength(0);
  });
});

describe('телефон: /m/connect', () => {
  beforeEach(() => resetConnectState());

  function renderConnect(routes: Record<string, unknown>, hash = `#${TOKEN}`) {
    window.history.replaceState(null, '', `/m/connect${hash}`);
    const fn = mockFetch(routes, { me: null });
    renderUi(
      <Routes>
        <Route path="/m/connect" element={<ConnectPage />} />
      </Routes>,
      { route: `/m/connect${hash}`, me: null },
    );
    return fn;
  }

  it('код прибирається з адреси до запиту, іде лише в тілі; камера → прев’ю → «Надіслати»', async () => {
    const urls: string[] = [];
    const fn = renderConnect({
      'POST /api/handoff/redeem': (b: unknown) => {
        urls.push(window.location.href);
        return {
          status: 200,
          body: { login: 'lab1', csrfToken: 'csrf-phone', expiresAt: Date.now() + 1e6, b },
        };
      },
      'POST /api/capture/photos': { id: 'd1' },
    });
    expect(await screen.findByTestId('connect-banner')).toHaveTextContent(
      'Підключено до lab1 · лише надсилання знімків',
    );
    expect(window.location.hash).toBe('');
    expect(urls[0]).not.toContain(TOKEN);
    const redeem = calls(fn, 'POST', '/api/handoff/redeem');
    expect(redeem).toHaveLength(1);
    expect(String(redeem[0][0])).not.toContain(TOKEN);
    expect(JSON.parse(String(redeem[0][1]!.body))).toEqual({ token: TOKEN });
    for (const [u] of fn.mock.calls) expect(String(u)).not.toContain(TOKEN);

    await userEvent.upload(
      screen.getByTestId('connect-camera'),
      new File([new Uint8Array(4)], 'p.jpg', { type: 'image/jpeg' }),
    );
    expect(screen.getByRole('img', { name: 'Прев’ю знімка' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
    expect(await screen.findByTestId('connect-sent')).toHaveTextContent(
      'Надіслано, заповніть дані на комп’ютері.',
    );
    const sent = calls(fn, 'POST', '/api/capture/photos')[0][1]!;
    expect((sent.headers as Record<string, string>)['X-CSRF-Token']).toBe('csrf-phone');
    expect(screen.getByRole('button', { name: 'Ще знімок' })).toBeInTheDocument();
  });

  it('прострочений або використаний код: «Код застарів, створіть новий на комп’ютері»; вхід логіном лишається', async () => {
    renderConnect({ 'POST /api/handoff/redeem': () => ({ status: 400, body: { code: 'HANDOFF_INVALID' } }) });
    expect(await screen.findByTestId('connect-stale')).toHaveTextContent(
      'Код застарів, створіть новий на комп’ютері.',
    );
    expect(screen.getByRole('link', { name: 'Увійти логіном і паролем' })).toHaveAttribute('href', '/m');
  });

  it('телефон відключили з комп’ютера: надсилання показує, що треба новий код', async () => {
    renderConnect({
      'POST /api/handoff/redeem': { login: 'lab1', csrfToken: 'c', expiresAt: 0 },
      'POST /api/capture/photos': () => ({ status: 401, body: { code: 'CAPTURE_UNAUTHENTICATED' } }),
    });
    await screen.findByTestId('connect-banner');
    await userEvent.upload(
      screen.getByTestId('connect-camera'),
      new File([new Uint8Array(4)], 'p.jpg', { type: 'image/jpeg' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
    expect(await screen.findByTestId('connect-stale')).toHaveTextContent('Телефон відключено');
  });

  it('без коду (перезавантаження сторінки): продовжує наявну сесію телефона', async () => {
    const fn = renderConnect(
      { '/api/capture/me': { login: 'lab1', csrfToken: 'c', expiresAt: 0, sent: 2 } },
      '',
    );
    expect(await screen.findByTestId('connect-banner')).toHaveTextContent('lab1');
    expect(calls(fn, 'POST', '/api/handoff/redeem')).toHaveLength(0);
  });
});
