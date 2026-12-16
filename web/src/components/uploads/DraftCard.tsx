import { useTranslation } from 'react-i18next';
import { ActionIcon, Button, Loader, SegmentedControl, Textarea, TextInput } from '@mantine/core';

import type { PatientOption } from '../../api/types';
import { type Draft, type DraftErrors, localDate, NOTE_MAX } from '../../lib/draft';
import { previewUrl } from '../../lib/photo';
import { PatientField } from './PatientField';

export function Thumb({ file, rotation, size = 132 }: { file: Blob; rotation: number; size?: number }) {
  const { t } = useTranslation('upload');
  const url = previewUrl(file);
  return (
    <div
      style={{
        width: size,
        height: size,
        flex: `0 0 ${size}px`,
        borderRadius: 10,
        background: 'var(--ms-viewer-bg)',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {url && (
        <img
          src={url}
          alt={t('draft.thumb')}
          data-testid="draft-thumb"
          data-rotation={rotation}
          style={{
            maxWidth: '100%',
            maxHeight: '100%',
            objectFit: 'contain',
            transform: `rotate(${rotation}deg)`,
            transition: 'transform 120ms ease',
          }}
        />
      )}
    </div>
  );
}

const STATE_TONE: Record<Draft['state'], string> = {
  draft: 'var(--ms-muted)',
  queued: 'var(--ms-muted)',
  sending: 'var(--ms-link)',
  sent: 'var(--ms-low-fg)',
  error: 'var(--ms-high-fg)',
};

export function DraftCard({
  d,
  errors,
  showErrors,
  many,
  locked,
  onChange,
  onRemove,
  onRotate,
  onFillAll,
}: {
  d: Draft;
  errors: DraftErrors;
  showErrors: boolean;
  many: boolean;
  locked: boolean;
  onChange: (p: Partial<Draft>) => void;
  onRemove: () => void;
  onRotate: () => void;
  onFillAll: () => void;
}) {
  const { t } = useTranslation('upload');
  const err = (k: keyof DraftErrors) =>
    (showErrors || k === 'file') && errors[k]
      ? t(`draft.err.${errors[k]}`, { year: new Date().getFullYear(), max: NOTE_MAX })
      : null;
  const disabled = locked || d.state === 'sent' || d.state === 'sending';
  const onFound = (p: PatientOption) =>
    onChange({
      ...(d.sex ? {} : p.sex ? { sex: p.sex } : {}),
      ...(d.birthYear ? {} : p.birthYear ? { birthYear: String(p.birthYear) } : {}),
    });
  return (
    <article
      data-testid="draft-card"
      data-state={d.state}
      aria-label={d.name}
      className="ms-card"
      style={{ padding: 16, display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
        <Thumb file={d.file} rotation={d.rotation} />
        <div style={{ display: 'flex', gap: 6 }}>
          <ActionIcon
            variant="default"
            size="lg"
            onClick={onRotate}
            disabled={disabled}
            aria-label={t('draft.rotate')}
            title={t('draft.rotate')}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M20 11a8 8 0 1 0-2.3 5.7" strokeLinecap="round" />
              <path d="M20 4v7h-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </ActionIcon>
          <ActionIcon
            variant="default"
            size="lg"
            onClick={onRemove}
            disabled={disabled}
            aria-label={t('draft.remove')}
            title={t('draft.remove')}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </ActionIcon>
        </div>
      </div>

      <div style={{ flex: '1 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600, overflowWrap: 'anywhere', flex: '1 1 auto' }}>{d.name}</span>
          {d.remoteId && (
            <span
              data-testid="draft-from-phone"
              style={{
                fontSize: 12,
                padding: '1px 8px',
                borderRadius: 10,
                background: 'var(--ms-surface-active)',
                color: 'var(--ms-link)',
              }}
            >
              {t('phone.fromPhone')}
            </span>
          )}
          <span
            data-testid="draft-state"
            style={{
              fontSize: 12,
              color: STATE_TONE[d.state],
              display: 'inline-flex',
              gap: 6,
              alignItems: 'center',
            }}
          >
            {d.state === 'sending' && <Loader size={12} />}
            {t(`draft.state.${d.state}`)}
          </span>
        </div>
        {(d.error || err('file')) && (
          <span data-testid="draft-error" role="alert" style={{ color: 'var(--ms-high-fg)', fontSize: 13 }}>
            {d.error ?? err('file')}
          </span>
        )}
        <fieldset disabled={disabled} style={{ border: 0, margin: 0, padding: 0, display: 'contents' }}>
          <PatientField
            size="sm"
            label={t('draft.patient')}
            placeholder={t('draft.patientPlaceholder')}
            value={d.patient}
            onChange={(patient) => onChange({ patient })}
            onFound={onFound}
            error={err('patient')}
          />
          <div
            style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>{t('draft.sex')}</span>
              <SegmentedControl
                size="xs"
                value={d.sex || 'none'}
                onChange={(v) => onChange({ sex: v === 'none' ? '' : (v as 'F' | 'M') })}
                data={[
                  { value: 'none', label: t('draft.sexNone') },
                  { value: 'F', label: t('draft.sexF') },
                  { value: 'M', label: t('draft.sexM') },
                ]}
                aria-label={t('draft.sex')}
              />
            </div>
            <TextInput
              size="sm"
              label={t('draft.birthYear')}
              placeholder="1961"
              inputMode="numeric"
              maxLength={4}
              value={d.birthYear}
              onChange={(e) => onChange({ birthYear: e.currentTarget.value.replace(/\D/g, '') })}
              error={err('birthYear')}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 500 }}>{t('draft.view')}</span>
              <SegmentedControl
                size="xs"
                value={d.view}
                onChange={(v) => onChange({ view: v as Draft['view'] })}
                data={[
                  { value: 'PA', label: 'PA' },
                  { value: 'AP', label: 'AP' },
                  { value: 'auto', label: t('draft.viewAuto') },
                ]}
                aria-label={t('draft.view')}
              />
            </div>
            <TextInput
              size="sm"
              type="date"
              label={t('draft.studyDate')}
              max={localDate()}
              value={d.studyDate}
              onChange={(e) => onChange({ studyDate: e.currentTarget.value })}
              error={err('studyDate')}
            />
          </div>
          <Textarea
            size="sm"
            label={t('draft.note')}
            placeholder={t('draft.notePlaceholder')}
            rows={2}
            value={d.note}
            onChange={(e) => onChange({ note: e.currentTarget.value })}
            error={err('note')}
          />
          {many && (
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={onFillAll}
              style={{ alignSelf: 'flex-start' }}
            >
              {t('draft.fillAll')}
            </Button>
          )}
        </fieldset>
      </div>
    </article>
  );
}
