import { act, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { POLL_MS, useLiveEvents } from '../api/events';
import { DemoBanner } from './DemoBanner';
import { WAKE_RETRY_MS, WAKE_SHOW_AFTER_MS, WakeGate } from './WakeGate';
import i18n from '../i18n';
import { alertsEnabled, setAlertsEnabled, useCriticalAlerts } from '../lib/alerts';
import { buildLut, lutAt, lutTables } from '../lib/palette';
import { calls, mockFetch } from '../test/render';
import { theme } from '../theme';
// @ts-expect-error js-модуль без типів
import { readDeployConfig, render as renderVercel, vercelConfig } from '../../scripts/vercel-config.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function wrap(ui: React.ReactNode, qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <MantineProvider theme={theme} env="test">
      <QueryClientProvider client={qc}>{ui}</QueryClientProvider>
    </MantineProvider>,
  );
}

const setHidden = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

function Live({ onState }: { onState: (s: string) => void }) {
  onState(useLiveEvents());
  return null;
}

function AlertsProbe() {
  const items = useCriticalAlerts();
  return <span data-testid="alerts">{items.map((a) => a.number).join(',')}</span>;
}

describe('опитування /api/changes замість SSE', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => {
    vi.useRealTimers();
    setHidden(false);
  });

  it('раз на 3 с, з since з попередньої відповіді; оновлює списки; сигнал критичного випадку один раз', async () => {
    setAlertsEnabled(true);
    let n = 0;
    const fn = mockFetch({
      '/api/changes': () => {
        n++;
        const change = { studyId: 's1', number: 7, status: 'done', risk: 'high', critical: ['Pneumothorax'] };
        return {
          status: 200,
          body: { now: `2026-12-15T10:00:0${n}.000Z`, removed: false, changes: n >= 2 ? [change] : [] },
        };
      },
    });
    const qc = new QueryClient();
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    let state = '';
    wrap(
      <>
        <Live onState={(s) => (state = s)} />
        <AlertsProbe />
      </>,
      qc,
    );
    await vi.waitFor(() => expect(calls(fn, 'GET', '/api/changes')).toHaveLength(1));
    expect(String(calls(fn, 'GET', '/api/changes')[0][0])).toBe('/api/changes');
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await vi.waitFor(() => expect(calls(fn, 'GET', '/api/changes')).toHaveLength(2));
    expect(String(calls(fn, 'GET', '/api/changes')[1][0])).toBe(
      `/api/changes?since=${encodeURIComponent('2026-12-15T10:00:01.000Z')}`,
    );
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await vi.waitFor(() => expect(calls(fn, 'GET', '/api/changes')).toHaveLength(3));
    expect(state).toBe('live');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['studies'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['study', 's1'] });
    expect(screen.getByTestId('alerts')).toHaveTextContent(/^7$/);
    setAlertsEnabled(false);
    expect(alertsEnabled()).toBe(false);
  });

  it('у фоновій вкладці пауза, після повернення: одразу запит', async () => {
    const fn = mockFetch({});
    wrap(<Live onState={() => undefined} />);
    await vi.waitFor(() => expect(calls(fn, 'GET', '/api/changes')).toHaveLength(1));
    act(() => setHidden(true));
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS * 5));
    expect(calls(fn, 'GET', '/api/changes')).toHaveLength(1);
    act(() => setHidden(false));
    await vi.waitFor(() => expect(calls(fn, 'GET', '/api/changes')).toHaveLength(2));
  });

  it('помилка мережі: стан «перепідключення», опитування триває', async () => {
    let fail = true;
    mockFetch({
      '/api/changes': () =>
        fail ? { status: 503, body: {} } : { status: 200, body: { now: 'x', removed: false, changes: [] } },
    });
    let state = '';
    wrap(<Live onState={(s) => (state = s)} />);
    await vi.waitFor(() => expect(state).toBe('reconnecting'));
    fail = false;
    await act(() => vi.advanceTimersByTimeAsync(POLL_MS));
    await vi.waitFor(() => expect(state).toBe('live'));
  });
});

describe('екран «Система прокидається…»', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it('API швидко відповів: екрана немає, одразу застосунок', async () => {
    mockFetch({});
    wrap(
      <WakeGate>
        <span>застосунок</span>
      </WakeGate>,
    );
    expect(await screen.findByText('застосунок')).toBeInTheDocument();
    expect(screen.queryByTestId('wake-screen')).not.toBeInTheDocument();
  });

  it('холодний старт: екран, повтори /api/health/deep, поки модель не готова', async () => {
    let n = 0;
    const fn = mockFetch({
      '/api/health/deep': () => {
        n++;
        if (n === 1) return { status: 502, body: 'Bad gateway' };
        const model = n >= 3 ? { ok: true } : { ok: false, error: 'sleeping' };
        return {
          status: n >= 3 ? 200 : 503,
          body: { status: n >= 3 ? 'ok' : 'degraded', db: { ok: true }, storage: { ok: true }, model },
        };
      },
    });
    wrap(
      <WakeGate>
        <span>застосунок</span>
      </WakeGate>,
    );
    await act(() => vi.advanceTimersByTimeAsync(WAKE_SHOW_AFTER_MS));
    expect(await screen.findByTestId('wake-screen')).toHaveTextContent('Система прокидається…');
    await act(() => vi.advanceTimersByTimeAsync(WAKE_RETRY_MS));
    await vi.waitFor(() => expect(calls(fn, 'GET', '/api/health/deep')).toHaveLength(2));
    expect(screen.getByTestId('wake-screen')).toHaveTextContent('Модельочікування');
    await act(() => vi.advanceTimersByTimeAsync(WAKE_RETRY_MS));
    expect(await screen.findByText('застосунок')).toBeInTheDocument();
    expect(screen.queryByTestId('wake-screen')).not.toBeInTheDocument();
  });
});

describe('банер демо', () => {
  it.each([
    ['uk', 'Демонстраційна версія на публічних знімках NIH. Не медичний виріб.'],
    ['en', 'Demo version on public NIH images. Not a medical device.'],
  ] as const)('%s', async (lang, text) => {
    await i18n.changeLanguage(lang);
    wrap(<DemoBanner />);
    expect(screen.getByTestId('demo-banner')).toHaveTextContent(text);
  });
});

describe('теплова карта без читання пікселів', () => {
  it('таблиці SVG-фільтра дають ту саму палітру, що colorize, для всіх 256 рівнів', () => {
    const lut = buildLut();
    const tables = lutTables(lut);
    for (let v = 0; v < 256; v++) {
      expect(lutAt(tables, v)).toEqual(Array.from(lut.slice(v * 4, v * 4 + 4)));
    }
  });
});

describe('vercel.json', () => {
  it('відповідає deploy.config.json: /api → Render, SPA, заголовки, B2 у img-src', () => {
    const cfg = readDeployConfig();
    expect(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).toBe(renderVercel(cfg));
    const v = vercelConfig(cfg);
    expect(v.rewrites[0]).toEqual({ source: '/api/:path*', destination: `${cfg.apiOrigin}/api/:path*` });
    expect(v.rewrites[1].destination).toBe('/index.html');
    const headers = Object.fromEntries(
      v.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]),
    );
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Content-Security-Policy']).toContain("connect-src 'self'");
    expect(headers['Content-Security-Policy']).toContain('https://*.backblazeb2.com');
  });

  it('адреса API: лише https-origin', () => {
    expect(() => vercelConfig({ apiOrigin: 'http://x.onrender.com', imageOrigins: [] })).toThrow();
    expect(() => vercelConfig({ apiOrigin: 'https://x.onrender.com/api', imageOrigins: [] })).toThrow();
  });
});
