import { Skeleton } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import { useConnections } from '../../api/client';
import { timeLabel } from '../../lib/format';

function Row({ ok, title, detail }: { ok: boolean | null; title: string; detail: string }) {
  const { t } = useTranslation('admin');
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }} data-testid="conn-row">
      <span
        aria-hidden
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          flex: '0 0 8px',
          background: ok === null ? 'var(--ms-faint)' : ok ? 'var(--ms-ok)' : 'var(--ms-high-fg)',
        }}
      />
      <span style={{ flex: '1 1 auto', fontWeight: 600 }}>
        {title}
        <span className="ms-visually-hidden">
          {ok === null ? t('conn.notConfigured') : ok ? t('conn.works') : t('conn.down')}
        </span>
      </span>
      <span style={{ color: 'var(--ms-muted)', fontSize: 13, textAlign: 'right', overflowWrap: 'anywhere' }}>
        {detail}
      </span>
    </div>
  );
}

export function ConnectionsSection() {
  const { t } = useTranslation('admin');
  const { data: c, isLoading } = useConnections();
  if (isLoading || !c) {
    return (
      <section aria-label={t('conn.title')} className="ms-admin-card">
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('conn.title')}</h2>
        <Skeleton height={150} />
      </section>
    );
  }
  return (
    <section aria-label={t('conn.title')} className="ms-admin-card">
      <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{t('conn.title')}</h2>
      <div>
        <Row
          ok={c.inference.ok}
          title={t('conn.model')}
          detail={
            c.inference.ok
              ? t('conn.modelValue', {
                  space: c.inference.space,
                  ms: c.inference.connectMs,
                  queue: c.analysis.queued + c.analysis.running,
                })
              : c.inference.error
          }
        />
        <Row
          ok={c.storage.ok}
          title={t('conn.storage')}
          detail={c.storage.ok ? t('conn.storageValue', { bucket: c.storage.bucket }) : c.storage.error}
        />
        <Row ok={c.db.ok} title={t('conn.db')} detail={c.db.ok ? t('conn.worksShort') : c.db.error} />
        <Row
          ok={c.demo.studies < c.demo.maxStudies}
          title={t('conn.demo')}
          detail={t('conn.demoValue', {
            studies: c.demo.studies,
            max: c.demo.maxStudies,
            days: c.demo.retentionDays,
            perUser: c.demo.uploadsPerUserHour,
            perIp: c.demo.uploadsPerIpHour,
          })}
        />
      </div>
      {c.lastStudy && (
        <span style={{ color: 'var(--ms-faint)', fontSize: 12 }}>
          {t('conn.lastStudy', {
            number: c.lastStudy.numberLabel,
            time: timeLabel(c.lastStudy.receivedAt),
            source: c.lastStudy.source === 'manual' ? t('conn.sourceManual') : t('conn.sourceSeed'),
          })}
        </span>
      )}
    </section>
  );
}
