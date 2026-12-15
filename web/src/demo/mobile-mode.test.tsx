import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import type { Role } from '../api/types';
import { Layout } from '../components/Layout';
import { isMobileDevice, MOBILE_QUERY, mobileMode, mobileUrl, setViewPreference } from '../lib/device';
import { LoginPage } from '../pages/LoginPage';
import { MobilePage } from '../pages/MobilePage';
import { UploadPage } from '../pages/UploadPage';
import { me, summary } from '../test/fixtures';
import { mockFetch, renderUi } from '../test/render';
// @ts-expect-error js-модуль без типів
import { readDeployConfig, vercelConfig } from '../../scripts/vercel-config.mjs';

function device({ coarse, width }: { coarse: boolean; width: number }) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (q: string) =>
      ({
        matches: q === MOBILE_QUERY && coarse && width <= 768,
        media: q,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        onchange: null,
        dispatchEvent: () => false,
      }) as MediaQueryList,
  );
}

const PHONE = { coarse: true, width: 390 };
const NARROW_DESKTOP = { coarse: false, width: 600 };
const TABLET = { coarse: true, width: 1024 };

beforeEach(() => localStorage.removeItem('ms-view'));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function login(roles: Role[]) {
  mockFetch({ '/api/uploads/config': {}, '/api/uploads': [] }, { me: me({ roles }) });
  renderUi(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/m" element={<div>Телефонна сторінка</div>} />
      <Route path="/upload" element={<div>Десктопне завантаження</div>} />
      <Route path="/" element={<div>Робочий список</div>} />
    </Routes>,
    { route: '/login', me: me({ roles }) },
  );
}

describe('визначення мобільного пристрою', () => {
  it('сенсорний екран ≤ 768 px: так; вузьке вікно з мишею і планшет 1024 px: ні', () => {
    device(PHONE);
    expect(isMobileDevice()).toBe(true);
    device(NARROW_DESKTOP);
    expect(isMobileDevice()).toBe(false);
    device(TABLET);
    expect(isMobileDevice()).toBe(false);
    expect(MOBILE_QUERY).toBe('(pointer: coarse) and (max-width: 768px)');
  });

  it('вибір «Повна версія» вимикає мобільний режим; localStorage недоступний: без помилок', () => {
    device(PHONE);
    expect(mobileMode()).toBe(true);
    setViewPreference('full');
    expect(localStorage.getItem('ms-view')).toBe('full');
    expect(mobileMode()).toBe(false);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => setViewPreference('mobile')).not.toThrow();
    expect(mobileMode()).toBe(true);
    setViewPreference('full');
    expect(mobileMode()).toBe(false);
  });

  it('адреса телефонної сторінки: з origin фронту', () => {
    expect(mobileUrl('https://mediscan-demo.vercel.app')).toBe('https://mediscan-demo.vercel.app/m');
    expect(mobileUrl()).toBe(`${window.location.origin}/m`);
  });
});

describe('редірект після входу за роллю', () => {
  it('телефон: лаборант -> /m', async () => {
    device(PHONE);
    login(['technician']);
    expect(await screen.findByText('Телефонна сторінка')).toBeInTheDocument();
  });

  it('телефон: лікар -> робочий список', async () => {
    device(PHONE);
    login(['doctor']);
    expect(await screen.findByText('Робочий список')).toBeInTheDocument();
  });

  it('звужене вікно на десктопі: лаборант лишається на /upload', async () => {
    device(NARROW_DESKTOP);
    login(['technician']);
    expect(await screen.findByText('Десктопне завантаження')).toBeInTheDocument();
  });

  it('телефон, раніше обрано «Повна версія»: лаборант -> /upload', async () => {
    device(PHONE);
    setViewPreference('full');
    login(['technician']);
    expect(await screen.findByText('Десктопне завантаження')).toBeInTheDocument();
  });

  it.each([
    [PHONE, true],
    [NARROW_DESKTOP, false],
  ])('підказка на сторінці входу (%o): %s', async (d, shown) => {
    device(d);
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
        'Після входу як лаборант (lab) одразу відкриється камера.',
      );
    } else {
      expect(screen.queryByTestId('mobile-login-hint')).not.toBeInTheDocument();
    }
  });
});

describe('«Повна версія» / «Мобільна версія»', () => {
  it('/m: унизу «Повна версія» -> вибір запам’ятовується, лаборант іде на /upload', async () => {
    device(PHONE);
    const tech = me({ roles: ['technician'] });
    mockFetch({ '/api/uploads/config': {}, '/api/uploads': [] }, { me: tech });
    renderUi(
      <Routes>
        <Route path="/m" element={<MobilePage />} />
        <Route path="/upload" element={<div>Десктопне завантаження</div>} />
      </Routes>,
      { route: '/m', me: tech },
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Повна версія' }));
    expect(await screen.findByText('Десктопне завантаження')).toBeInTheDocument();
    expect(localStorage.getItem('ms-view')).toBe('full');
  });

  it('/m відкривається і з десктопа', async () => {
    device(NARROW_DESKTOP);
    const tech = me({ roles: ['technician'] });
    mockFetch({ '/api/uploads/config': {}, '/api/uploads': [] }, { me: tech });
    renderUi(<MobilePage />, { route: '/m', me: tech });
    expect(await screen.findByTestId('view-full')).toBeInTheDocument();
  });

  it('лікар на телефоні: компактний список; «Повна версія» вмикає звичайний, «Мобільна версія» повертає', async () => {
    device(PHONE);
    mockFetch({ '/api/studies/summary': summary });
    const { container } = renderUi(
      <Layout live="live">
        <div>сторінка</div>
      </Layout>,
    );
    const shell = container.querySelector('.ms-shell')!;
    expect(shell).toHaveClass('ms-mobile');
    await userEvent.click(screen.getByRole('button', { name: 'Повна версія' }));
    expect(shell).not.toHaveClass('ms-mobile');
    await userEvent.click(screen.getByRole('button', { name: 'Мобільна версія' }));
    expect(shell).toHaveClass('ms-mobile');
  });

  it('логотип у бічній панелі веде на робочий список', async () => {
    device(NARROW_DESKTOP);
    mockFetch({ '/api/studies/summary': summary });
    renderUi(
      <Routes>
        <Route
          path="/stats"
          element={
            <Layout live="live">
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
  });

  it('десктоп: перемикача немає', async () => {
    device(NARROW_DESKTOP);
    mockFetch({ '/api/studies/summary': summary });
    const { container } = renderUi(
      <Layout live="live">
        <div>сторінка</div>
      </Layout>,
    );
    await act(async () => {});
    expect(container.querySelector('.ms-shell')).not.toHaveClass('ms-mobile');
    expect(screen.queryByTestId('view-full')).not.toBeInTheDocument();
  });
});

describe('десктопне завантаження: «Сфотографувати телефоном»', () => {
  it('на телефоні кнопки немає', async () => {
    device(PHONE);
    mockFetch({ '/api/uploads/config': {}, '/api/uploads': [] }, { me: me({ roles: ['technician'] }) });
    renderUi(<UploadPage />, { me: me({ roles: ['technician'] }) });
    await screen.findByText('Як сфотографувати екран');
    expect(screen.queryByTestId('phone-camera-button')).not.toBeInTheDocument();
  });
});

describe('vercel.json: SPA-маршрути', () => {
  it('прямий захід і оновлення /m та інших маршрутів віддають index.html; /api і /assets: ні', () => {
    const spa = vercelConfig(readDeployConfig()).rewrites[1];
    expect(spa.destination).toBe('/index.html');
    const re = new RegExp(`^${spa.source.replace('(?!', '(?!')}$`);
    for (const p of ['/m', '/m/', '/upload', '/studies/abc', '/stats', '/admin', '/login', '/'])
      expect(re.test(p)).toBe(true);
    for (const p of ['/api/health', '/assets/index-abc.js']) expect(re.test(p)).toBe(false);
  });
});
