import { Button, Loader } from '@mantine/core';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { fetchDeepHealth } from '../api/client';
import type { DeepHealth } from '../api/types';
import { Logo } from '../components/Logo';

export const WAKE_RETRY_MS = 3000;
export const WAKE_REQUEST_MS = 75_000;
export const WAKE_SHOW_AFTER_MS = 700;
export const WAKE_SLOW_MS = 120_000;

type Phase = 'checking' | 'waking' | 'ready';

function Step({ label, ok }: { label: string; ok: boolean | undefined }) {
  const { t } = useTranslation();
  return (
    <li style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {ok ? (
        <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: 'var(--ms-ok)' }} />
      ) : (
        <Loader size={10} />
      )}
      <span style={{ flex: 1 }}>{label}</span>
      <span style={{ color: ok ? 'var(--ms-ok)' : 'var(--ms-muted)' }}>
        {ok ? t('wake.ready') : t('wake.waiting')}
      </span>
    </li>
  );
}

export function WakeGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [phase, setPhase] = useState<Phase>('checking');
  const [last, setLast] = useState<DeepHealth | null>(null);
  const [apiUp, setApiUp] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = Date.now();
    let stopped = false;
    let ctrl: AbortController | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    const show = setTimeout(
      () => !stopped && setPhase((p) => (p === 'checking' ? 'waking' : p)),
      WAKE_SHOW_AFTER_MS,
    );
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 1000);

    const check = async () => {
      ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl?.abort(), WAKE_REQUEST_MS);
      try {
        const h = await fetchDeepHealth(ctrl.signal);
        if (stopped) return;
        setApiUp(true);
        setLast(h);
        if (h.status === 'ok') {
          stopped = true;
          clearInterval(tick);
          setPhase('ready');
          return;
        }
      } catch {
      } finally {
        clearTimeout(timeout);
      }
      if (!stopped) retry = setTimeout(() => void check(), WAKE_RETRY_MS);
    };
    void check();
    return () => {
      stopped = true;
      ctrl?.abort();
      clearTimeout(show);
      clearInterval(tick);
      if (retry) clearTimeout(retry);
    };
  }, []);

  if (phase === 'ready') return <>{children}</>;
  if (phase === 'checking') return null;
  return (
    <div className="ms-wake" data-testid="wake-screen">
      <div
        className="ms-card"
        role="status"
        aria-live="polite"
        style={{
          width: '100%',
          maxWidth: 440,
          borderRadius: 14,
          padding: 28,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Logo size={36} />
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>{t('wake.title')}</h1>
        </div>
        <span style={{ color: 'var(--ms-text-soft)' }}>{t('wake.text')}</span>
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <Step label={t('wake.api')} ok={apiUp && last?.db.ok} />
          <Step label={t('wake.storage')} ok={last?.storage.ok} />
          <Step label={t('wake.model')} ok={last?.model.ok} />
        </ul>
        <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('wake.elapsed', { s: elapsed })}</span>
        {elapsed * 1000 >= WAKE_SLOW_MS && (
          <>
            <span style={{ color: 'var(--ms-mid-fg)', fontSize: 13 }}>{t('wake.slow')}</span>
            <Button variant="subtle" onClick={() => setPhase('ready')}>
              {t('wake.skip')}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
