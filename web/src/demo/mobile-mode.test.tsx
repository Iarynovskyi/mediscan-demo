import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import type { Role } from '../api/types';
import { AppRoutes } from '../App';
import { Layout } from '../components/Layout';
import { isPhone, mobileUrl, phoneAllows } from '../lib/device';
import { LoginPage } from '../pages/LoginPage';
import { MobilePage } from '../pages/MobilePage';
import { UploadPage } from '../pages/UploadPage';
import { me, summary } from '../test/fixtures';
import { mockFetch, renderUi } from '../test/render';
// @ts-expect-error js-модуль без типів
import { readDeployConfig, vercelConfig } from '../../scripts/vercel-config.mjs';

function screenSize(width: number, height: number) {
  vi.spyOn(window, 'screen', 'get').mockReturnValue({ width, height } as Screen);
}

const PHONE: [number, number] = [390, 844];
const PHONE_LANDSCAPE: [number, number] = [844, 390];
const TABLET: [number, number] = [820, 1180];
const LAPTOP: [number, number] = [1366, 768];

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const UPLOADS = { '/api/uploads/config': {}, '/api/uploads': [] };

function login(roles: Role[]) {
  mockFetch(UPLOADS, { me: me({ roles }) });
  renderUi(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/m" element={<div>Телефонна сторінка</div>} />
      <Route path="/upload" element={<div>Десктопне завантаження</div>} />
      <Route path="/admin" element={<div>Адмінка</div>} />
      <Route path="/" element={<div>Робочий список</div>} />
    </Routes>,
    { route: '/login', me: me({ roles }) },
  );
}

describe('телефон визначається за розміром екрана', () => {
  it('коротша сторона екрана < 768 px: телефон, у будь-якій орієнтації; планшет і ноутбук: ні', () => {
    screenSize(...PHONE);
    expect(isPhone()).toBe(true);
    screenSize(...PHONE_LANDSCAPE);
    expect(isPhone()).toBe(true);
    screenSize(...TABLET);
    expect(isPhone()).toBe(false);
    screenSize(...LAPTOP);
    expect(isPhone()).toBe(false);
  });

  it('на телефоні дозволені лише вхід, зміна пароля і /m', () => {
    for (const p of ['/login', '/change-password', '/m', '/m/']) expect(phoneAllows(p)).toBe(true);
    for (const p of ['/', '/upload', '/uploads/1', '/studies/s1', '/stats', '/admin', '/mx'])
      expect(phoneAllows(p)).toBe(false);
  });

  it('адреса телефонної сторінки: з origin фронту', () => {
    expect(mobileUrl('https://mediscan-demo.vercel.app')).toBe('https://mediscan-demo.vercel.app/m');
    expect(mobileUrl()).toBe(`${window.location.origin}/m`);
  });
});

describe('редірект після входу', () => {
  it.each([[['technician']], [['doctor']], [['admin']]] as [Role[]][])('телефон: %s -> /m', async (roles) => {
    screenSize(...PHONE);
    login(roles);
    expect(await screen.findByText('Телефонна сторінка')).toBeInTheDocument();
  });

  it('звужене вікно на ноутбуці: як на десктопі', async () => {
    screenSize(...LAPTOP);
    login(['technician']);
    expect(await screen.findByText('Десктопне завантаження')).toBeInTheDocument();
  });

  it.each([
    [PHONE, true],
    [LAPTOP, false],
  ])('підказка на сторінці входу (%o): %s', async (size, shown) => {
    screenSize(...size);
    mockFetch({}, { me: null });
    renderUi(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
      </Routes>,
      { route: '/login', me: null },
    );
    await screen.findByTestId('demo-accounts');
    if (shown) {
      expect(screen.getByTestId('mobile-login-hint')).toHaveTextContent(
        'З телефона можна лише сфотографувати знімок і змінити пароль.',
      );
    } else {
      expect(screen.queryByTestId('mobile-login-hint')).not.toBeInTheDocument();
    }
  });
});

describe('телефон: будь-яка інша адреса веде на /m', () => {
  it.each(['/', '/studies/s1', '/upload', '/stats', '/admin'])('%s -> /m', async (route) => {
    screenSize(...PHONE);
    mockFetch({ ...UPLOADS, '/api/studies/summary': summary }, { me: me({ roles: ['doctor'] }) });
    renderUi(<AppRoutes />, { route, me: me({ roles: ['doctor'] }) });
    expect(await screen.findByTestId('mobile-page')).toBeInTheDocument();
    expect(document.querySelector('.ms-shell')).toBeNull();
  });

  it('без входу: на сторінку входу з поверненням на /m', async () => {
    screenSize(...PHONE);
    mockFetch({}, { me: null });
    renderUi(<AppRoutes />, { route: '/studies/s1', me: null });
    expect(await screen.findByTestId('mobile-login-hint')).toBeInTheDocument();
  });

  it('адміністратор на телефоні: пояснення і вихід, без посилання на робочий список', async () => {
    screenSize(...PHONE);
    mockFetch(UPLOADS, { me: me({ roles: ['admin'] }) });
    renderUi(<AppRoutes />, { route: '/admin', me: me({ roles: ['admin'] }) });
    expect(await screen.findByTestId('forbidden-text')).toHaveTextContent(
      'З телефона доступне лише фотографування',
    );
    expect(screen.getByRole('button', { name: 'Вийти' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /робочий список/i })).toBeNull();
  });

  it('ноутбук: маршрути як раніше', async () => {
    screenSize(...LAPTOP);
    mockFetch({ ...UPLOADS, '/api/studies/summary': summary }, { me: me({ roles: ['technician'] }) });
    renderUi(<AppRoutes />, { route: '/upload', me: me({ roles: ['technician'] }) });
    await act(async () => {});
    expect(screen.queryByTestId('mobile-page')).toBeNull();
  });
});

describe('/m: зміна пароля', () => {
  it('посилання на зміну пароля, а при DEMO_LOCK_PASSWORDS: «недоступно в демо»', async () => {
    screenSize(...PHONE);
    const tech = me({ roles: ['technician'] });
    mockFetch(UPLOADS, { me: tech });
    renderUi(
      <Routes>
        <Route path="/m" element={<MobilePage />} />
        <Route path="/change-password" element={<div>Форма пароля</div>} />
      </Routes>,
      { route: '/m', me: tech },
    );
    await userEvent.click(await screen.findByRole('link', { name: 'Змінити пароль' }));
    expect(await screen.findByText('Форма пароля')).toBeInTheDocument();
  });

  it('заблоковано: без посилання', async () => {
    screenSize(...PHONE);
    const tech = me({ roles: ['technician'], passwordLocked: true });
    mockFetch(UPLOADS, { me: tech });
    renderUi(<MobilePage />, { route: '/m', me: tech });
    expect(await screen.findByTestId('mobile-password')).toHaveTextContent(
      'Змінити пароль: недоступно в демо',
    );
    expect(screen.queryByRole('link', { name: 'Змінити пароль' })).toBeNull();
  });
});

describe('бічна панель', () => {
  it('без перемикача версій', async () => {
    screenSize(...LAPTOP);
    mockFetch({ '/api/studies/summary': summary });
    renderUi(
      <Layout>
        <div>сторінка</div>
      </Layout>,
    );
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Повна версія' })).toBeNull();
  });

  it('логотип у бічній панелі веде на робочий список', async () => {
    screenSize(...LAPTOP);
    mockFetch({ '/api/studies/summary': summary });
    localStorage.setItem('ms-nav-collapsed', '0');
    renderUi(
      <Routes>
        <Route
          path="/stats"
          element={
            <Layout>
              <div>статистика</div>
            </Layout>
          }
        />
        <Route path="/" element={<div>робочий список</div>} />
      </Routes>,
      { route: '/stats' },
    );
    const home = screen.getByTestId('nav-home');
    expect(home).toHaveAttribute('href', '/');
    expect(home).toHaveAccessibleName('MediScan: на робочий список');
    await userEvent.click(home);
    expect(await screen.findByText('робочий список')).toBeInTheDocument();
    localStorage.removeItem('ms-nav-collapsed');
  });
});

describe('десктопне завантаження', () => {
  it('кнопка «Сфотографувати телефоном» є', async () => {
    screenSize(...LAPTOP);
    mockFetch(UPLOADS, { me: me({ roles: ['technician'] }) });
    renderUi(<UploadPage />, { me: me({ roles: ['technician'] }) });
    await screen.findByText('Як сфотографувати екран');
    expect(screen.getByTestId('phone-camera-button')).toBeInTheDocument();
  });
});

describe('vercel.json: SPA-маршрути', () => {
  it('прямий захід і оновлення /m та інших маршрутів віддають index.html; /api і /assets: ні', () => {
    const spa = vercelConfig(readDeployConfig()).rewrites[0];
    expect(spa.destination).toBe('/index.html');
    const re = new RegExp(`^${spa.source.replace('(?!', '(?!')}$`);
    for (const p of ['/m', '/m/', '/upload', '/studies/abc', '/stats', '/admin', '/login', '/'])
      expect(re.test(p)).toBe(true);
    for (const p of ['/api/health', '/assets/index-abc.js']) expect(re.test(p)).toBe(false);
  });
});
