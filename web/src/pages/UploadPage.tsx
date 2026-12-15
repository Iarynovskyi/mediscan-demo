import { useTranslation } from 'react-i18next';
import { Alert, Button, Progress } from '@mantine/core';
import { type DragEvent, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { useUploadConfig } from '../api/client';
import { Disclaimer } from '../components/Disclaimer';
import { DraftCard } from '../components/uploads/DraftCard';
import { PhoneCameraButton } from '../components/uploads/PhoneCamera';
import { useDrafts } from '../components/uploads/useDrafts';
import { useDevice } from '../lib/device';
import { hasErrors } from '../lib/draft';

const ACCEPT = 'image/jpeg,image/png,.jpg,.jpeg,.png';

const card: React.CSSProperties = {
  background: 'var(--ms-surface)',
  border: '1px solid var(--ms-border)',
  borderRadius: 12,
};

export function UploadPage() {
  const { t } = useTranslation('upload');
  const navigate = useNavigate();
  const { data: cfg } = useUploadConfig();
  const { mobileDevice } = useDevice();
  const q = useDrafts(cfg?.maxUploadMb ?? 10);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<{ sent: string[]; failed: number; stopped: string | null } | null>(
    null,
  );
  const input = useRef<HTMLInputElement>(null);

  const add = (files: FileList | File[] | null) => {
    const list = Array.from(files ?? []);
    if (list.length) {
      setResult(null);
      q.add(list);
    }
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(e.dataTransfer.files);
  };
  const pending = q.pending;
  const invalid = pending.filter((d) => hasErrors(q.errorsOf(d))).length;
  const done = q.drafts.filter((d) => d.state === 'sent' || d.state === 'error').length;
  const submit = async () => {
    const r = await q.submitAll();
    if (!r) return;
    const ids = r.sent.map((d) => d.uploadId!).filter(Boolean);
    if (ids.length && !r.failed && !r.stopped) {
      void navigate(`/uploads?batch=${ids.join(',')}`);
      return;
    }
    setResult({ sent: ids, failed: r.failed, stopped: r.stopped });
  };

  return (
    <>
      <header style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 300px' }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>{t('title')}</h1>
          <span style={{ color: 'var(--ms-muted)' }}>{t('intro')}</span>
        </div>
        <Link to="/uploads" style={{ color: 'var(--ms-link)' }} data-testid="sent-link">
          {t('sent.link')}
        </Link>
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'flex-start' }}>
        <div style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            data-testid="dropzone"
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={onDrop}
            style={{
              border: `2px dashed ${over ? 'var(--ms-accent)' : 'var(--ms-border-strong)'}`,
              borderRadius: 14,
              background: over ? 'var(--ms-surface-active)' : 'var(--ms-sidebar)',
              padding: q.drafts.length ? '18px 20px' : '40px 24px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: q.drafts.length ? 8 : 12,
              textAlign: 'center',
            }}
          >
            {!q.drafts.length && (
              <svg
                width="44"
                height="44"
                viewBox="0 0 24 24"
                aria-hidden
                fill="none"
                stroke="var(--ms-link)"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 15V4M7 9l5-5 5 5" />
                <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
              </svg>
            )}
            <span style={{ fontSize: q.drafts.length ? 15 : 17, fontWeight: 600 }}>
              {q.drafts.length ? t('dropMore') : t('drop')}
            </span>
            <span style={{ color: 'var(--ms-muted)' }}>{t('dropHint', { max: cfg?.maxUploadMb ?? 10 })}</span>
            {cfg && (
              <span style={{ color: 'var(--ms-muted)', fontSize: 13 }} data-testid="demo-limits">
                {t('demoLimits', { left: cfg.uploadsLeft, max: cfg.uploadsPerHour, days: cfg.retentionDays })}
              </span>
            )}
            <Button
              size={q.drafts.length ? 'sm' : 'md'}
              variant={q.drafts.length ? 'default' : 'filled'}
              disabled={q.busy}
              onClick={() => input.current?.click()}
            >
              {t('choose')}
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              accept={ACCEPT}
              hidden
              aria-label={t('filesAria')}
              data-testid="file-input"
              onChange={(e) => {
                add(e.target.files);
                e.target.value = '';
              }}
            />
          </div>

          {q.drafts.length > 0 && (
            <section
              aria-label={t('draft.region')}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('draft.notSent')}</span>
              {q.drafts.map((d) => (
                <DraftCard
                  key={d.key}
                  d={d}
                  errors={q.errorsOf(d)}
                  showErrors={q.showErrors}
                  many={q.pending.length > 1}
                  locked={q.busy}
                  onChange={(p) => q.patch(d.key, p)}
                  onRemove={() => q.remove(d.key)}
                  onRotate={() => q.rotate(d.key)}
                  onFillAll={() => q.fillAll(d.key)}
                />
              ))}
            </section>
          )}

          {result && (result.failed > 0 || result.stopped) && (
            <Alert color="yellow" variant="light" data-testid="send-result" title={t('draft.partialTitle')}>
              {result.stopped ?? t('draft.partial', { sent: result.sent.length, failed: result.failed })}{' '}
              {result.sent.length > 0 && (
                <Link to={`/uploads?batch=${result.sent.join(',')}`}>{t('draft.openSent')}</Link>
              )}
            </Alert>
          )}

          {pending.length > 0 && (
            <div className="ms-card ms-submit-bar" data-testid="submit-bar">
              <div
                style={{ flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}
              >
                {q.busy ? (
                  <>
                    <span style={{ fontSize: 13 }}>
                      {t('draft.progress', { done, total: q.drafts.length })}
                    </span>
                    <Progress
                      value={(done / Math.max(1, q.drafts.length)) * 100}
                      size="sm"
                      aria-label={t('draft.progressAria')}
                    />
                  </>
                ) : (
                  <span
                    style={{
                      fontSize: 13,
                      color: q.showErrors && invalid ? 'var(--ms-high-fg)' : 'var(--ms-muted)',
                    }}
                  >
                    {q.showErrors && invalid
                      ? t('draft.fixErrors', { count: invalid })
                      : t('draft.ready', { count: pending.length })}
                  </span>
                )}
              </div>
              <Button size="md" onClick={() => void submit()} loading={q.busy} data-testid="submit-drafts">
                {t('draft.submit', { count: pending.length })}
              </Button>
            </div>
          )}
          <Disclaimer />
        </div>

        <aside
          aria-label={t('phone.title')}
          style={{
            ...card,
            flex: '1 1 300px',
            maxWidth: '100%',
            boxSizing: 'border-box',
            borderRadius: 14,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('phone.title')}</h2>
          <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('phone.scan')}</span>
          {!mobileDevice && <PhoneCameraButton />}
          <div
            style={{
              borderTop: '1px solid var(--ms-border)',
              paddingTop: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              fontSize: 13,
              color: 'var(--ms-text-soft)',
            }}
          >
            <span style={{ fontWeight: 600, color: 'var(--ms-text)' }}>{t('phone.howTitle')}</span>
            <span>{t('phone.how1')}</span>
            <span>{t('phone.how2')}</span>
            <span>{t('phone.how3')}</span>
            <span style={{ color: 'var(--ms-muted)' }}>{t('phone.howNote')}</span>
          </div>
        </aside>
      </div>
    </>
  );
}
