import { Alert, Button, Loader, Modal } from '@mantine/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { errorText } from '../../api/client';
import {
  connectUrl,
  createHandoff,
  disconnectPhone,
  type HandoffCode,
  handoffStatus,
} from '../../api/handoff';
import { mobileUrl } from '../../lib/device';
import { QrCode } from './QrCode';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function phoneReach(loc: Pick<Location, 'hostname' | 'protocol'> = window.location) {
  const local = LOCAL_HOSTS.includes(loc.hostname) || loc.hostname.endsWith('.localhost');
  return { local, https: loc.protocol === 'https:' };
}

function PhoneIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <rect x="6" y="2" width="12" height="20" rx="2.5" />
      <path d="M11 18h2" strokeLinecap="round" />
    </svg>
  );
}

function clock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'code'; code: HandoffCode }
  | { kind: 'expired' }
  | { kind: 'connected'; id: string; device: string | null }
  | { kind: 'disconnected' }
  | { kind: 'error'; message: string };

function useHandoff(open: boolean) {
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [now, setNow] = useState(() => Date.now());
  const started = useRef(false);

  const newCode = useCallback(async () => {
    setPhase({ kind: 'loading' });
    try {
      setPhase({ kind: 'code', code: await createHandoff() });
      setNow(Date.now());
    } catch (e) {
      setPhase({ kind: 'error', message: errorText(e) });
    }
  }, []);

  useEffect(() => {
    if (!open || started.current) return;
    started.current = true;
    void newCode();
  }, [open, newCode]);

  const waitingId = phase.kind === 'code' ? phase.code.id : null;
  const expiresAt = phase.kind === 'code' ? Date.parse(phase.code.expiresAt) : 0;
  useEffect(() => {
    if (!open || !waitingId) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(() => {
      void handoffStatus(waitingId)
        .then((st) => {
          if (st.state === 'connected') setPhase({ kind: 'connected', id: st.id, device: st.device });
          else if (st.state === 'expired') setPhase({ kind: 'expired' });
        })
        .catch(() => undefined);
    }, 2000);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [open, waitingId]);

  const connectedId = phase.kind === 'connected' ? phase.id : null;
  useEffect(() => {
    if (!open || !connectedId) return;
    const poll = setInterval(() => {
      void handoffStatus(connectedId)
        .then((st) => st.state !== 'connected' && setPhase({ kind: 'disconnected' }))
        .catch(() => undefined);
    }, 5000);
    return () => clearInterval(poll);
  }, [open, connectedId]);

  const disconnect = async () => {
    if (phase.kind !== 'connected') return;
    try {
      await disconnectPhone(phase.id);
      setPhase({ kind: 'disconnected' });
    } catch (e) {
      setPhase({ kind: 'error', message: errorText(e) });
    }
  };

  const view: Phase = phase.kind === 'code' && now >= expiresAt ? { kind: 'expired' } : phase;
  return { phase: view, left: expiresAt - now, newCode, disconnect };
}

export function PhoneCameraButton() {
  const { t } = useTranslation('upload');
  const [open, setOpen] = useState(false);
  const reach = phoneReach();
  const { phase, left, newCode, disconnect } = useHandoff(open);
  const connected = phase.kind === 'connected';
  return (
    <>
      <Button
        variant="filled"
        leftSection={<PhoneIcon />}
        onClick={() => setOpen(true)}
        data-testid="phone-camera-button"
      >
        {connected ? t('phone.connectedShort') : t('phone.button')}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title={t('phone.modalTitle')} centered size="sm">
        <div data-testid="phone-camera-modal" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {phase.kind === 'code' && (
            <>
              <QrCode text={connectUrl(phase.code.token)} size={220} />
              <span
                data-testid="handoff-timer"
                aria-live="off"
                style={{
                  alignSelf: 'center',
                  fontVariantNumeric: 'tabular-nums',
                  color: 'var(--ms-text-soft)',
                }}
              >
                {t('phone.validFor', { time: clock(left) })}
              </span>
              <ol
                style={{
                  margin: 0,
                  paddingLeft: 20,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  fontSize: 14,
                }}
              >
                <li>{t('phone.step1')}</li>
                <li>{t('phone.step2')}</li>
              </ol>
            </>
          )}
          {phase.kind === 'loading' && <Loader size="sm" style={{ alignSelf: 'center' }} />}
          {phase.kind === 'expired' && (
            <span role="status" data-testid="handoff-expired">
              {t('phone.expired')}
            </span>
          )}
          {phase.kind === 'disconnected' && (
            <span role="status" data-testid="handoff-disconnected">
              {t('phone.disconnected')}
            </span>
          )}
          {phase.kind === 'error' && (
            <Alert color="red" variant="light" data-testid="handoff-error">
              {phase.message}
            </Alert>
          )}
          {connected && (
            <div
              role="status"
              data-testid="handoff-connected"
              style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
            >
              <span style={{ fontWeight: 700, color: 'var(--ms-low-fg)' }}>{t('phone.connected')}</span>
              {phase.device && (
                <span style={{ color: 'var(--ms-text-soft)', fontSize: 13 }}>{phase.device}</span>
              )}
              <span style={{ fontSize: 13 }}>{t('phone.connectedHint')}</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            {connected ? (
              <Button
                variant="default"
                color="red"
                onClick={() => void disconnect()}
                data-testid="handoff-disconnect"
              >
                {t('phone.disconnect')}
              </Button>
            ) : (
              phase.kind !== 'loading' && (
                <Button
                  variant={phase.kind === 'code' ? 'default' : 'filled'}
                  onClick={() => void newCode()}
                  data-testid="handoff-new-code"
                >
                  {t('phone.newCode')}
                </Button>
              )
            )}
          </div>
          {(reach.local || !reach.https) && (
            <Alert color="yellow" variant="light" title={t('phone.unreachable')}>
              {reach.local ? t('phone.localhost') : t('phone.noHttps')}
            </Alert>
          )}
          <span style={{ color: 'var(--ms-muted)', fontSize: 12 }} data-testid="mobile-url">
            {t('phone.fallback', { url: mobileUrl() })}
          </span>
        </div>
      </Modal>
    </>
  );
}
