import { useTranslation } from 'react-i18next';

import { codedErrorText, useModelDown } from '../../api/client';
import type { StudyDetail } from '../../api/types';
import { levelOf, warningText } from '../../lib/format';
import { riskWhyText } from '../../lib/rules';

const NOT_FINDINGS = new Set(['No Finding', 'Support Devices']);

export function TriageCard({ s }: { s: StudyDetail }) {
  const modelDown = useModelDown();
  const { t } = useTranslation('study');
  const a = s.analysis;
  const waiting = s.status === 'received' || s.status === 'analyzing';
  const title =
    s.status === 'failed'
      ? t('triage.failed')
      : s.status === 'unreliable'
        ? t('common:risk.unreliable')
        : s.risk && !waiting
          ? t('why.title', { risk: t(`common:risk.${s.risk}`) })
          : t('common:risk.analyzing');
  const checkXray =
    s.status !== 'unreliable' && (a?.inputWarnings ?? []).some((w) => w.code === 'maybe_not_xray');
  const warnings = (a?.inputWarnings ?? []).filter((w) => !(checkXray && w.code === 'maybe_not_xray'));
  const noClearFindings =
    s.risk === 'mid' &&
    s.status === 'done' &&
    !(a?.predictions ?? []).some((p) => !NOT_FINDINGS.has(p.name_en) && levelOf(p) !== 'unlikely');
  const why =
    s.status === 'done' || s.status === 'reviewed'
      ? (riskWhyText(s.riskReason, s.risk) ?? (noClearFindings ? t('triage.noClearFindings') : null))
      : null;
  return (
    <section
      aria-label={t('triage.region')}
      className="ms-why"
      data-tone={s.status === 'unreliable' ? 'unrel' : undefined}
    >
      <span className="ms-why-title">{title}</span>
      {why && (
        <p className="ms-why-text" data-testid="risk-short">
          {why}
        </p>
      )}
      {s.status === 'failed' && (
        <p className="ms-why-text">
          {t('triage.failedText', { error: s.error ? codedErrorText(s.error) : t('common:status.failed') })}
        </p>
      )}
      {checkXray && (
        <p
          className="ms-why-text"
          style={{ fontWeight: 600, color: 'var(--ms-mid-fg)' }}
          data-testid="check-xray"
        >
          {t('triage.checkXray')}
        </p>
      )}
      {waiting && (
        <p className="ms-why-text" style={{ color: 'var(--ms-muted)' }} data-testid="triage-waiting">
          {modelDown ? t('triage.modelDown') : t('triage.analyzing')}
        </p>
      )}
      {warnings.length > 0 && (
        <ul className="ms-why-list">
          {warnings.map((w) => (
            <li key={w.code}>
              {warningText(w)}
              {w.severity === 'severe' ? t('triage.severe') : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
