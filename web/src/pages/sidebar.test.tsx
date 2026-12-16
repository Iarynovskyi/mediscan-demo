import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';

import type { Health } from '../api/types';
import { Layout } from '../components/Layout';
import i18n from '../i18n';
import { detail, me, summary } from '../test/fixtures';
import { mockFetch, renderUi } from '../test/render';
import { StudyPage } from './StudyPage';

const OK: Health = {
  status: 'ok',
  db: { ok: true },
  storage: { ok: true },
  inference: { ok: true, space: 'owner/mediscan-inference', connectMs: 900 },
};
const deep = (h: Health) => ({ status: h.status, db: h.db, storage: h.storage, model: h.inference });
const MODEL_DOWN: Health = { ...OK, status: 'degraded', inference: { ok: false, error: 'down' } };

function renderLayout(health: Health, lang: 'uk' | 'en' = 'uk') {
  mockFetch(
    { '/api/studies/summary': summary, '/api/health/deep': deep(health) },
    { me: me({ locale: lang }) },
  );
  return renderUi(
    <Layout>
      <div>сторінка</div>
    </Layout>,
    { me: me({ locale: lang }) },
  );
}

describe('бічна панель', () => {
  beforeEach(() => localStorage.removeItem('ms-nav-collapsed'));

  it('індикатора «Усе працює» немає; банер лише коли модель недоступна', async () => {
    await i18n.changeLanguage('uk');
    renderLayout(OK);
    await screen.findByTestId('user-menu-button');
    expect(screen.queryByTestId('system-status')).toBeNull();
    expect(screen.queryByText('Усе працює')).toBeNull();
    expect(screen.queryByTestId('model-down-banner')).toBeNull();
  });

  it.each([
    ['uk', 'Аналіз нових знімків тимчасово призупинено'],
    ['en', 'Analysis of new images is paused'],
  ] as const)('модель недоступна: банер угорі сторінки (%s)', async (lang, banner) => {
    await i18n.changeLanguage(lang);
    renderLayout(MODEL_DOWN, lang);
    expect(await screen.findByTestId('model-down-banner')).toHaveTextContent(banner);
    expect(screen.getByTestId('model-down-banner')).toHaveAttribute('role', 'alert');
  });

  it('кнопка «sidebar» праворуч від логотипа; згорнута: лише логотип, він і розгортає; стан запам’ятовується', async () => {
    await i18n.changeLanguage('uk');
    vi.stubGlobal('innerWidth', 1440);
    const { unmount } = renderLayout(OK);
    const nav = screen.getByRole('navigation', { name: 'Головне меню' });
    expect(nav).not.toHaveAttribute('data-collapsed');
    const head = nav.querySelector('.ms-nav-head')!;
    const collapse = screen.getByTestId('nav-toggle');
    expect(collapse).toHaveAccessibleName('Згорнути меню');
    expect(head).toContainElement(collapse);
    expect(head.firstElementChild).toBe(screen.getByTestId('nav-home'));
    expect(head.lastElementChild).toBe(collapse);

    await userEvent.click(collapse);
    expect(nav).toHaveAttribute('data-collapsed');
    expect(screen.queryByTestId('nav-home')).toBeNull();
    const expand = screen.getByTestId('nav-toggle');
    expect(expand).toHaveAccessibleName('Розгорнути меню');
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(expand.querySelector('.ms-nav-logo svg')).not.toBeNull();
    expect(expand.querySelector('.ms-nav-logo-alt svg')).not.toBeNull();
    expect(head.children).toHaveLength(1);
    expect(within(nav).getByRole('link', { name: 'Робочий список' })).toBeInTheDocument();
    expect(localStorage.getItem('ms-nav-collapsed')).toBe('1');
    unmount();
    renderLayout(OK);
    expect(screen.getByRole('navigation', { name: 'Головне меню' })).toHaveAttribute('data-collapsed');
    await userEvent.click(screen.getByTestId('nav-toggle'));
    expect(screen.getByRole('navigation', { name: 'Головне меню' })).not.toHaveAttribute('data-collapsed');
    vi.unstubAllGlobals();
  });

  it('меню профілю в обох станах панелі закривається Esc і кліком поза ним', async () => {
    await i18n.changeLanguage('uk');
    vi.stubGlobal('innerWidth', 1440);
    renderLayout(OK);
    await userEvent.click(screen.getByTestId('user-menu-button'));
    expect(await screen.findByTestId('user-menu')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('user-menu')).toBeNull());

    await userEvent.click(screen.getByTestId('nav-toggle'));
    await userEvent.click(screen.getByTestId('user-menu-button'));
    expect(await screen.findByTestId('user-menu')).toBeInTheDocument();
    await userEvent.click(document.body);
    await waitFor(() => expect(screen.queryByTestId('user-menu')).toBeNull());
    vi.unstubAllGlobals();
  });

  it('планшет (< 1200 px): згорнута за замовчуванням; сховище недоступне: без помилок', async () => {
    vi.stubGlobal('innerWidth', 1024);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    renderLayout(OK);
    expect(screen.getByRole('navigation', { name: 'Головне меню' })).toHaveAttribute('data-collapsed');
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
});

describe('меню користувача', () => {
  it('рядок «аватар + логін» без шеврона; у меню без імені й аватара: роль, мова, тема, сигнал, пароль, вихід', async () => {
    await i18n.changeLanguage('uk');
    renderLayout(OK);
    const btn = await screen.findByTestId('user-menu-button');
    expect(btn).toHaveTextContent('RAradiolog1');
    expect(btn.querySelectorAll('svg')).toHaveLength(0);
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(btn);
    const menu = await screen.findByTestId('user-menu');
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(within(menu).getByTestId('user-roles')).toHaveTextContent(/^Лікар/);
    expect(menu).not.toHaveTextContent('radiolog1');
    expect(menu.querySelector('.ms-avatar')).toBeNull();
    expect(menu).not.toHaveTextContent('Звук і плашка');
    expect(within(menu).getByTestId('language-switch')).toBeInTheDocument();
    expect(within(menu).getByTestId('theme-switch')).toHaveTextContent('ТемнаСвітла');
    expect(within(menu).getByRole('switch', { name: 'Сигнал критичних випадків' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Змінити пароль' })).toBeInTheDocument();
    expect(within(menu).getByRole('button', { name: 'Вийти' })).toBeInTheDocument();
  });
});

describe('картка без сервісу моделі', () => {
  it('знімок відкривається; теплова карта й аналіз: пояснення замість помилки', async () => {
    await i18n.changeLanguage('uk');
    const d = { ...detail(), status: 'analyzing' as const };
    mockFetch({
      [`/api/studies/${d.id}`]: d,
      [`POST /api/studies/${d.id}/lock`]: d.review,
      [`DELETE /api/studies/${d.id}/lock`]: () => ({ status: 204 }),
      '/api/health/deep': deep(MODEL_DOWN),
    });
    renderUi(
      <Routes>
        <Route path="/studies/:id" element={<StudyPage />} />
      </Routes>,
      { route: `/studies/${d.id}` },
    );
    expect(await screen.findByTestId('heatmap-unavailable')).toHaveTextContent(
      'Теплова карта тимчасово недоступна',
    );
    expect(screen.getByTestId('triage-waiting')).toHaveTextContent(
      'Аналіз тимчасово недоступний і почнеться, щойно сервіс запрацює',
    );
    expect(screen.getByRole('img', { name: /Знімок/ }).querySelector('img')).toHaveAttribute(
      'src',
      `/api/studies/${d.id}/image`,
    );
  });
});
