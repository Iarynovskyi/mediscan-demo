import { useTranslation } from 'react-i18next';

import type { StudyDetail } from '../../api/types';
import { className, pct, timeLabel } from '../../lib/format';
import { DynamicsBadge } from '../badges';

export function DynamicsCard({ s }: { s: StudyDetail }) {
  const { t } = useTranslation('study');
  if (!s.previous) {
    return <span className="ms-muted-line">{t('dynamics.noPrevious')}</span>;
  }
  const d = s.dynamics;
  const caption = t('dynamics.title', {
    when: timeLabel(s.previous.studyDate ?? s.previous.receivedAt),
    number: s.previous.numberLabel,
  });
  if (!d) {
    return (
      <section aria-label={t('dynamics.region')} className="ms-dyn-wrap">
        <span className="ms-dyn-caption">{caption}</span>
        <span className="ms-muted-line">
          {s.analysis ? t('dynamics.previousNotAnalyzed') : t('dynamics.afterAnalysis')}
        </span>
      </section>
    );
  }
  return (
    <section aria-label={t('dynamics.region')} className="ms-dyn-wrap">
      <span className="ms-dyn-caption">{caption}</span>
      {d.warning && (
        <span role="status" className="ms-dyn-warn" data-testid="dynamics-warning">
          {t(`dynamics.warning.${d.warning}`, {
            defaultValue: d.warning,
            before: d.previousView ?? '?',
            now: d.currentView ?? '?',
          })}
        </span>
      )}
      {d.previousUnreliable && <span className="ms-dyn-warn">{t('dynamics.previousUnreliable')}</span>}
      <div role="table" aria-label={t('dynamics.region')} className="ms-dyn">
        <div role="row" className="ms-dyn-row ms-dyn-head">
          <span role="columnheader">{t('dynamics.col.state')}</span>
          <span role="columnheader">{t('dynamics.col.change')}</span>
          <span role="columnheader">{t('dynamics.col.label')}</span>
        </div>
        {d.rows.map((r) => {
          const name = className(r.name_en);
          return (
            <div role="row" key={r.id} className="ms-dyn-row" data-testid={`dynamics-${r.id}`}>
              <span role="cell" className="ms-dyn-name" title={name}>
                {name}
              </span>
              <span role="cell" className="ms-dyn-pct">
                {pct(r.previous)} → {pct(r.current)}
              </span>
              <span role="cell">
                <DynamicsBadge label={r.label} />
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
