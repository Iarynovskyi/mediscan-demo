import { TextInput, Tooltip } from '@mantine/core';
import { useTranslation } from 'react-i18next';

import type { Prediction, VerdictValue } from '../../api/types';
import { className, levelLabel, levelOf, pct } from '../../lib/format';
import { displayOrder, isMain } from '../../lib/heatmap';
import { levelNoteText } from '../../lib/rules';
import { LowAccuracyBadge } from '../badges';
import type { DraftVerdict } from './useReview';

export interface VerdictProps {
  verdicts: Map<number, DraftVerdict>;
  editable: boolean;
  onVerdict: (classId: number, verdict: VerdictValue | null) => void;
  onComment: (classId: number, comment: string) => void;
}

function VoteButton({
  kind,
  on,
  disabled,
  name,
  onClick,
}: {
  kind: VerdictValue;
  on: boolean;
  disabled: boolean;
  name: string;
  onClick: () => void;
}) {
  const fg = kind === 'agree' ? 'var(--ms-low-fg)' : 'var(--ms-high-fg)';
  const bg = kind === 'agree' ? 'var(--ms-low-bg)' : 'var(--ms-high-bg)';
  const { t } = useTranslation('study');
  const label = kind === 'agree' ? t('verdict.agree') : t('verdict.disagree');
  return (
    <button
      type="button"
      aria-label={`${label}: ${name}`}
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      title={label}
      className="ms-vote"
      data-on={on || undefined}
      style={{
        background: on ? bg : 'transparent',
        color: on ? fg : 'var(--ms-faint)',
        borderColor: on ? fg : 'var(--ms-border-strong)',
        cursor: disabled ? 'default' : 'pointer',
        opacity: disabled && !on ? 0.45 : 1,
      }}
    >
      {kind === 'agree' ? (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M5 12l5 5 9-10" />
        </svg>
      ) : (
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      )}
    </button>
  );
}

const LEVEL_COLOR = {
  likely: 'var(--ms-high-fg)',
  possible: 'var(--ms-mid-fg)',
  unlikely: 'var(--ms-faint)',
} as const;

export function ConditionsList({
  predictions,
  selected,
  onSelect,
  review,
  noFindingRule,
}: {
  predictions: Prediction[];
  noFindingRule?: string;
  selected: number | null;
  onSelect: (id: number) => void;
  review?: VerdictProps;
}) {
  const { t } = useTranslation('study');
  const ordered = [...predictions].sort(displayOrder);
  const sorted = [...ordered.filter(isMain), ...ordered.filter((p) => !isMain(p))];
  const rated = review ? [...review.verdicts.values()] : [];
  const legend = [t('conditions.probabilityHint'), noFindingRule].filter(Boolean).join(' ');
  return (
    <section aria-label={t('conditions.region')} className="ms-conds">
      <div className="ms-conds-head">
        <span>
          {t('conditions.col.state')}
          <Tooltip label={legend} multiline w={320} withArrow>
            <span className="ms-info" data-testid="level-legend" tabIndex={0}>
              <span aria-hidden>i</span>
              <span className="ms-visually-hidden">{legend}</span>
            </span>
          </Tooltip>
        </span>
        <span>{t('conditions.col.level')}</span>
        <span>%</span>
        <span
          style={{ textAlign: 'right' }}
          data-testid={review && rated.length > 0 ? 'verdict-count' : undefined}
        >
          {review && rated.length > 0
            ? `✓ ${rated.filter((v) => v.verdict === 'agree').length} · ✗ ${rated.filter((v) => v.verdict === 'disagree').length}`
            : ''}
        </span>
      </div>
      {sorted.map((p) => {
        const level = levelOf(p);
        const on = p.id === selected;
        const v = review?.verdicts.get(p.id);
        const name = className(p.name_en);
        const note = levelNoteText(p.level_note);
        const relative = level === 'possible' && p.relative ? p.relative : null;
        const relText = relative
          ? relative >= 10
            ? t('common:relative.max')
            : t('common:relative.times', { x: relative })
          : null;
        const probHint = relative
          ? t('common:relative.hint', { pct: pct(p.probability), prev: pct(p.prevalence ?? 0) })
          : t('conditions.probabilityHint');
        const reassuring = p.name_en === 'No Finding' && level !== 'unlikely';
        return (
          <div key={p.id} className="ms-cond-wrap">
            <div data-testid={`condition-${p.id}`} className="ms-cond" data-selected={on || undefined}>
              <button
                type="button"
                className="ms-cond-main"
                aria-pressed={on}
                aria-label={t('conditions.buttonLabel', {
                  name,
                  level: levelLabel(level),
                  pct: pct(p.probability),
                  low: p.low_accuracy ? t('conditions.lowAccuracyAria') : '',
                })}
                aria-describedby={note ? `level-note-${p.id}` : undefined}
                onClick={() => onSelect(p.id)}
              >
                <span className="ms-cond-name">
                  <span className="ms-cond-text" title={name}>
                    {name}
                  </span>
                  {p.low_accuracy && <LowAccuracyBadge auroc={p.auroc} source={p.auroc_source} compact />}
                  {note && (
                    <Tooltip label={note} multiline w={300} withArrow>
                      <span data-testid="level-note" className="ms-info">
                        <span aria-hidden>i</span>
                        <span className="ms-visually-hidden" id={`level-note-${p.id}`}>
                          {note}
                        </span>
                      </span>
                    </Tooltip>
                  )}
                </span>
                <span
                  className="ms-cond-level"
                  data-level={level}
                  style={{ color: reassuring ? 'var(--ms-low-fg)' : LEVEL_COLOR[level] }}
                >
                  {levelLabel(level)}
                </span>
                <Tooltip label={probHint} multiline w={300} withArrow>
                  <span
                    className="ms-cond-pct"
                    data-testid={relText ? 'relative' : 'probability'}
                    style={relText ? { color: 'var(--ms-mid-fg)' } : undefined}
                  >
                    {relText ?? pct(p.probability)}
                  </span>
                </Tooltip>
              </button>
              {review && (
                <span className="ms-cond-votes">
                  <VoteButton
                    kind="agree"
                    name={name}
                    on={v?.verdict === 'agree'}
                    disabled={!review.editable}
                    onClick={() => review.onVerdict(p.id, 'agree')}
                  />
                  <VoteButton
                    kind="disagree"
                    name={name}
                    on={v?.verdict === 'disagree'}
                    disabled={!review.editable}
                    onClick={() => review.onVerdict(p.id, 'disagree')}
                  />
                </span>
              )}
            </div>
            {review && v?.verdict === 'disagree' && (
              <TextInput
                aria-label={t('verdict.commentAria', { name })}
                placeholder={t('verdict.commentPlaceholder')}
                value={v.comment}
                readOnly={!review.editable}
                maxLength={500}
                size="xs"
                onChange={(e) => review.onComment(p.id, e.currentTarget.value)}
              />
            )}
          </div>
        );
      })}
    </section>
  );
}
