import { Alert, Button, Loader } from '@mantine/core';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ApiError, errorText } from '../api/client';
import { type CaptureSession, captureMe, redeemHandoff, sendCapturePhoto } from '../api/handoff';
import { Logo } from '../components/Logo';
import { FULL, loadPhoto, previewUrl, releasePreview, render, toJpeg } from '../lib/photo';

let hashToken: string | null = null;
const redeems = new Map<string, Promise<CaptureSession>>();

export function takeHashToken(loc: Location = window.location, history: History = window.history): string {
  if (hashToken === null || loc.hash.length > 1) {
    hashToken = loc.hash.slice(1);
    if (loc.hash) history.replaceState(history.state, '', loc.pathname + loc.search);
  }
  return hashToken;
}

export function resetConnectState(): void {
  hashToken = null;
  redeems.clear();
}

function redeemOnce(token: string): Promise<CaptureSession> {
  let p = redeems.get(token);
  if (!p) {
    p = redeemHandoff(token);
    redeems.set(token, p);
  }
  return p;
}

async function prepare(file: Blob): Promise<Blob> {
  try {
    return await toJpeg(render(await loadPhoto(file), 0, FULL, 3000));
  } catch {
    return file;
  }
}

type Phase =
  | { kind: 'connecting' }
  | { kind: 'stale' }
  | { kind: 'ended' }
  | {
      kind: 'ready';
      s: CaptureSession;
      photo: Blob | null;
      sending: boolean;
      sent: boolean;
      error: string | null;
    };

const ended = (e: unknown) => e instanceof ApiError && (e.status === 401 || e.status === 403);

export function ConnectPage() {
  const { t } = useTranslation('mobile');
  const [phase, setPhase] = useState<Phase>({ kind: 'connecting' });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    const token = takeHashToken();
    const start = token ? redeemOnce(token) : captureMe();
    start
      .then(
        (s) => alive && setPhase({ kind: 'ready', s, photo: null, sending: false, sent: false, error: null }),
      )
      .catch(() => alive && setPhase({ kind: 'stale' }));
    return () => {
      alive = false;
    };
  }, []);

  const photo = phase.kind === 'ready' ? phase.photo : null;
  useEffect(() => () => void (photo && releasePreview(photo)), [photo]);

  const pick = (f: File | undefined) => {
    if (!f || phase.kind !== 'ready') return;
    setPhase({ ...phase, photo: f, sent: false, error: null });
  };

  const sendPhoto = async () => {
    if (phase.kind !== 'ready' || !phase.photo) return;
    const cur = phase;
    setPhase({ ...cur, sending: true, error: null });
    try {
      await sendCapturePhoto(await prepare(cur.photo!), cur.s.csrfToken);
      setPhase({ ...cur, photo: null, sending: false, sent: true, error: null });
    } catch (e) {
      if (ended(e)) setPhase({ kind: 'ended' });
      else setPhase({ ...cur, sending: false, error: errorText(e) });
    }
  };

  return (
    <main className="ms-connect" data-testid="connect-page">
      <header style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Logo />
        <span style={{ fontWeight: 700 }}>MediScan</span>
      </header>

      {phase.kind === 'connecting' && (
        <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <Loader size="sm" />
          {t('connect.connecting')}
        </div>
      )}

      {(phase.kind === 'stale' || phase.kind === 'ended') && (
        <div
          role="alert"
          data-testid="connect-stale"
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <strong style={{ fontSize: 18 }}>
            {phase.kind === 'stale' ? t('connect.stale') : t('connect.ended')}
          </strong>
          <span style={{ color: 'var(--ms-text-soft)' }}>{t('connect.staleHint')}</span>
          <Link to="/m" style={{ color: 'var(--ms-link)' }}>
            {t('connect.loginInstead')}
          </Link>
        </div>
      )}

      {phase.kind === 'ready' && (
        <>
          <div data-testid="connect-banner" className="ms-connect-banner">
            {t('connect.banner', { login: phase.s.login })}
          </div>
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            data-testid="connect-camera"
            aria-label={t('connect.shoot')}
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {phase.photo ? (
            <img
              src={previewUrl(phase.photo) ?? undefined}
              alt={t('connect.preview')}
              className="ms-connect-preview"
            />
          ) : (
            phase.sent && (
              <div role="status" data-testid="connect-sent" className="ms-connect-sent">
                {t('connect.sent')}
              </div>
            )
          )}
          {phase.error && (
            <Alert color="red" variant="light">
              {phase.error}
            </Alert>
          )}
          <div className="ms-connect-actions">
            {phase.photo ? (
              <>
                <Button
                  size="lg"
                  onClick={() => void sendPhoto()}
                  loading={phase.sending}
                  data-testid="connect-send"
                >
                  {t('connect.send')}
                </Button>
                <Button
                  size="lg"
                  variant="default"
                  disabled={phase.sending}
                  onClick={() => input.current?.click()}
                >
                  {t('connect.retake')}
                </Button>
              </>
            ) : (
              <Button size="lg" onClick={() => input.current?.click()} data-testid="connect-shoot">
                {phase.sent ? t('connect.another') : t('connect.shoot')}
              </Button>
            )}
          </div>
        </>
      )}
    </main>
  );
}
