import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { Layout } from '../components/Layout';
import i18n from '../i18n';
import { me, summary } from '../test/fixtures';
import { mockFetch, renderUi } from '../test/render';
import { ChangePasswordPage } from './ChangePasswordPage';

const OK = { status: 'ok', db: { ok: true }, storage: { ok: true }, model: { ok: true } };

function menu(locked: boolean) {
  const user = me({ passwordLocked: locked });
  mockFetch({ '/api/studies/summary': summary, '/api/health/deep': OK }, { me: user });
  renderUi(
    <Layout live="live">
      <div>сторінка</div>
    </Layout>,
    { me: user },
  );
}

describe('DEMO_LOCK_PASSWORDS у web', () => {
  beforeEach(() => i18n.changeLanguage('uk'));

  it('заблоковано: у меню замість переходу до форми коротке «недоступно в демо»', async () => {
    menu(true);
    await userEvent.click(await screen.findByTestId('user-menu-button'));
    const m = await screen.findByTestId('user-menu');
    expect(within(m).queryByRole('button', { name: 'Змінити пароль' })).toBeNull();
    expect(within(m).getByTestId('password-locked')).toHaveTextContent('Змінити пароль: недоступно в демо');
  });

  it('не заблоковано: пункт «Змінити пароль» як раніше', async () => {
    menu(false);
    await userEvent.click(await screen.findByTestId('user-menu-button'));
    const m = await screen.findByTestId('user-menu');
    expect(within(m).getByRole('button', { name: 'Змінити пароль' })).toBeInTheDocument();
    expect(within(m).queryByTestId('password-locked')).toBeNull();
  });

  it('пряма адреса /change-password при блокуванні: без форми', async () => {
    const user = me({ passwordLocked: true });
    mockFetch({}, { me: user });
    renderUi(<ChangePasswordPage />, { me: user, route: '/change-password' });
    expect(await screen.findByTestId('password-locked')).toHaveTextContent(
      'Зміна пароля недоступна в демо. Зверніться до адміністратора.',
    );
    expect(screen.queryByLabelText(/Новий пароль/)).toBeNull();
  });
});
