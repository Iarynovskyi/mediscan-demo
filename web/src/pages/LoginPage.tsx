import { useTranslation } from 'react-i18next';
import { Alert, Button, PasswordInput, TextInput } from '@mantine/core';
import { type FormEvent, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router';

import { errorText } from '../api/client';
import { afterLogin } from '../auth/access';
import { mobileMode, useDevice } from '../lib/device';
import { useAuth } from '../auth/AuthProvider';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { Logo } from '../components/Logo';

const DEMO_ACCOUNTS = [
  { login: 'doctor', role: 'doctor' },
  { login: 'lab', role: 'technician' },
  { login: 'admin', role: 'admin' },
] as const;

export function LoginPage() {
  const { t } = useTranslation('auth');
  const { me, reason, login } = useAuth();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { mobileDevice } = useDevice();
  if (me) {
    const to = me.user.mustChangePassword
      ? '/change-password'
      : afterLogin(params.get('next'), me.user.roles, mobileMode());
    return <Navigate to={to} replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!form.login.trim() || !form.password) {
      setError(t('enterBoth'));
      return;
    }
    setBusy(true);
    try {
      await login(form.login, form.password);
    } catch (err) {
      setError(errorText(err));
      setForm((f) => ({ ...f, password: '' }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: 'calc(100vh - var(--ms-demo-h))',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '40px 16px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <LanguageSwitch size="xs" />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifyContent: 'center' }}>
          <Logo size={40} />
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontWeight: 700, fontSize: 22 }}>MediScan</span>
            <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('common:app.tagline')}</span>
          </div>
        </div>

        <form
          onSubmit={(e) => void onSubmit(e)}
          noValidate
          className="ms-card"
          style={{ borderRadius: 14, padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}
        >
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{t('title')}</h1>
          {mobileDevice && (
            <span data-testid="mobile-login-hint" style={{ color: 'var(--ms-text-soft)', fontSize: 13 }}>
              {t('mobileHint')}
            </span>
          )}
          {reason === 'expired' && !error && (
            <Alert color="yellow" variant="light" title={t('expiredTitle')}>
              {t('expiredText')}
            </Alert>
          )}
          {error && (
            <Alert color="red" variant="light" role="alert">
              {error}
            </Alert>
          )}
          <TextInput
            label={t('field.login')}
            placeholder={t('field.login')}
            size="md"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            value={form.login}
            onChange={(e) => setForm({ ...form, login: e.currentTarget.value })}
          />
          <PasswordInput
            visibilityToggleButtonProps={{ 'aria-label': t('common:actions.togglePassword') }}
            label={t('field.password')}
            size="md"
            autoComplete="current-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.currentTarget.value })}
          />
          <Button type="submit" size="md" h={46} mt={6} loading={busy}>
            {t('submit')}
          </Button>
          <div
            data-testid="demo-accounts"
            style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}
          >
            <span style={{ color: 'var(--ms-muted)' }}>{t('demo.accounts')}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {DEMO_ACCOUNTS.map((a) => (
                <Button
                  key={a.login}
                  type="button"
                  size="compact-sm"
                  variant={form.login === a.login ? 'light' : 'default'}
                  onClick={() => setForm((f) => ({ ...f, login: a.login }))}
                >
                  {a.login} · {t(`common:roles.${a.role}`)}
                </Button>
              ))}
            </div>
            <span style={{ color: 'var(--ms-faint)', fontSize: 12 }}>{t('demo.passwords')}</span>
          </div>
        </form>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            color: 'var(--ms-muted)',
            fontSize: 13,
            textAlign: 'center',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--ms-ok)' }} />
            {t('localServer')}
          </span>
          <span style={{ color: 'var(--ms-faint)', fontSize: 12 }}>{t('common:disclaimer')}</span>
        </div>
      </div>
    </div>
  );
}
