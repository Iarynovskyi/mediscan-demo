import { useTranslation } from 'react-i18next';
import { Button } from '@mantine/core';
import { Link, useSearchParams } from 'react-router';

import { useUploads } from '../api/client';
import type { Upload } from '../api/types';
import { useAuth } from '../auth/AuthProvider';
import { Disclaimer } from '../components/Disclaimer';
import { UploadReason, UploadStatus, UploadWarnings, uploadMeta } from '../components/uploads/UploadStatus';
import { timeLabel } from '../lib/format';

function FileIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="var(--ms-muted)"
      strokeWidth="1.8"
    >
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}

export function SentRow({ u, doctor, fresh }: { u: Upload; doctor: boolean; fresh: boolean }) {
  const { t } = useTranslation('upload');
  const name = `${u.kindLabel}${u.numberLabel ? ` · ${u.numberLabel}` : ''}`;
  let action: React.ReactNode = null;
  if (doctor && u.studyId && u.stage !== 'uploaded' && u.stage !== 'analyzing') {
    action = <Link to={`/studies/${u.studyId}`}>{t('open')}</Link>;
  } else if (u.studyId || u.stage === 'uploaded') {
    action = <Link to={`/uploads/${u.id}`}>{t('viewImage')}</Link>;
  }
  return (
    <div
      data-testid="upload-row"
      data-fresh={fresh || undefined}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '8px 14px',
        padding: '12px 16px',
        borderBottom: '1px solid var(--ms-row-border)',
        background: fresh ? 'var(--ms-new-bg)' : undefined,
      }}
    >
      <FileIcon />
      <div style={{ flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <span style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
          {u.patientCode} · {name}
          {fresh && (
            <span style={{ color: 'var(--ms-new-fg)', fontSize: 12, fontWeight: 500 }}>
              {' '}
              · {t('sent.fresh')}
            </span>
          )}
        </span>
        <span style={{ color: 'var(--ms-muted)', fontSize: 12, overflowWrap: 'anywhere' }}>
          {uploadMeta(u)} · {timeLabel(u.createdAt)}
        </span>
        <UploadReason u={u} />
        {u.stage !== 'unreliable' && <UploadWarnings u={u} />}
      </div>
      <UploadStatus u={u} short />
      <span style={{ fontSize: 13, minWidth: 120, textAlign: 'right' }}>{action}</span>
    </div>
  );
}

export function SentPage() {
  const { t } = useTranslation('upload');
  const { hasRole } = useAuth();
  const [params] = useSearchParams();
  const batch = new Set((params.get('batch') ?? '').split(',').filter(Boolean));
  const { data: uploads, isLoading } = useUploads();
  const list = [...(uploads ?? [])].sort((a, b) => Number(batch.has(b.id)) - Number(batch.has(a.id)));
  return (
    <>
      <header style={{ display: 'flex', alignItems: 'flex-end', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 300px' }}>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>{t('sent.title')}</h1>
          <span style={{ color: 'var(--ms-muted)' }}>
            {batch.size ? t('sent.batch', { count: batch.size }) : t('sent.intro')}
          </span>
        </div>
        <Button component={Link} to="/upload">
          {t('sent.more')}
        </Button>
      </header>
      <section
        aria-label={t('sent.title')}
        className="ms-card"
        style={{ overflow: 'hidden' }}
        data-testid="sent-list"
      >
        {list.map((u) => (
          <SentRow key={u.id} u={u} doctor={hasRole('doctor')} fresh={batch.has(u.id)} />
        ))}
        {!isLoading && !list.length && (
          <div style={{ padding: '14px 16px', color: 'var(--ms-muted)' }}>{t('recentEmpty')}</div>
        )}
      </section>
      {!hasRole('doctor') && <span style={{ color: 'var(--ms-faint)', fontSize: 12 }}>{t('techNote')}</span>}
      <Disclaimer />
    </>
  );
}
