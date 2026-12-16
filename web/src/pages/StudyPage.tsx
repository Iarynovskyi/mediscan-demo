import { Alert, Button, Popover, Skeleton, Slider, Tooltip } from '@mantine/core';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { errorText, heatmapUrl, imageUrl, useModelDown, useStudy } from '../api/client';
import type { Prediction, StudyDetail } from '../api/types';
import { Conclusion, ReviewActions } from '../components/study/Conclusion';
import { useReview } from '../components/study/useReview';
import { DemoTruthPanel } from '../components/study/DemoTruthPanel';
import { ConditionsList } from '../components/study/ConditionsList';
import { DynamicsCard } from '../components/study/DynamicsCard';
import { TriageCard } from '../components/study/TriageCard';
import { clampZoom, DEFAULT_VIEW, Viewer, type ViewState } from '../components/viewer/Viewer';
import { RiskBadge } from '../components/badges';
import { className, dateTimeLabel, patientLabel, timeLabel, viewLabel } from '../lib/format';
import { mainFindingClass, prefetchClasses, prefetchHeatmaps } from '../lib/heatmap';

export const OPACITIES = [0, 0.3, 0.6, 0.9] as const;

export function defaultClass(s: StudyDetail): number | null {
  return mainFindingClass(s.analysis?.predictions ?? []);
}

function ToolIcon({ d, circle }: { d: string; circle?: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {circle && <circle cx="11" cy="11" r="7" />}
      <path d={d} />
    </svg>
  );
}

function Header({ s }: { s: StudyDetail }) {
  const { t } = useTranslation('study');
  const demographics = [
    s.patientBirthYear ? t('header.born', { year: s.patientBirthYear }) : null,
    s.patientSex ? t(`header.sex.${s.patientSex}`) : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <header className="ms-study-head">
      <Link to="/" className="ms-study-back">
        ← {t('header.backShort')}
      </Link>
      <div className="ms-study-title">
        <h1>{s.patientName || patientLabel(s.patientCode)}</h1>
        <span className="ms-study-meta" data-testid="study-meta">
          {demographics && <span data-testid="patient-demographics">{demographics}</span>}
          <span>{s.numberLabel}</span>
          <span>{viewLabel(s)}</span>
          <span>{dateTimeLabel(s.studyDate ?? s.receivedAt)}</span>
          {s.patientName && <span data-testid="patient-code">{patientLabel(s.patientCode)}</span>}
        </span>
        {s.note && (
          <span className="ms-study-note" data-testid="study-note">
            {t('header.note', { note: s.note })}
          </span>
        )}
      </div>
      <span className="ms-study-badge" data-testid="study-risk">
        <RiskBadge risk={s.risk} status={s.status} />
      </span>
    </header>
  );
}

const two = (n: number) => String(n).padStart(2, '0');

function LockBanner({
  login,
  until,
  onTakeOver,
  busy,
}: {
  login: string;
  until: string;
  onTakeOver: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation('study');
  const d = new Date(until);
  return (
    <div
      role="status"
      data-testid="lock-banner"
      style={{
        background: 'var(--ms-mid-bg)',
        border: '1px solid var(--ms-mid-bd)',
        color: 'var(--ms-mid-fg)',
        borderRadius: 10,
        padding: '10px 14px',
        fontSize: 13,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '8px 12px',
      }}
    >
      <span style={{ flex: '1 1 220px' }}>
        <b>{t('common:status.locked', { login })}</b>{' '}
        {t('lock.text', { time: `${two(d.getHours())}:${two(d.getMinutes())}` })}
      </span>
      <Button size="xs" variant="outline" color="yellow" loading={busy} onClick={onTakeOver}>
        {t('lock.takeOver')}
      </Button>
    </div>
  );
}

function NewImagesBanner({ count, at }: { count: number; at: string }) {
  const { t } = useTranslation('study');
  const d = new Date(at);
  return (
    <div
      role="status"
      data-testid="new-images-banner"
      style={{
        background: 'var(--ms-unrel-bg)',
        border: '1px solid var(--ms-unrel-bd)',
        color: 'var(--ms-unrel-fg)',
        borderRadius: 10,
        padding: '10px 14px',
        fontSize: 13,
        lineHeight: 1.5,
      }}
    >
      <b>{t('newImages.title')}</b>{' '}
      {t('newImages.text', { count, time: `${two(d.getHours())}:${two(d.getMinutes())}` })}
    </div>
  );
}

function HistoryNote({ s }: { s: StudyDetail }) {
  const { t } = useTranslation('study');
  const view = (v: string | null) => (v ? viewLabel({ viewCode: v }) : t('history.unknownView'));
  const h = s.analysisHistory ?? [];
  const cur = h.find((x) => x.current);
  const prev = h.filter((x) => !x.current).at(-1);
  if (!(cur && prev && cur.reason === 'better_view')) return null;
  return (
    <div
      data-testid="history-note"
      style={{ color: 'var(--ms-muted)', fontSize: 12, display: 'flex', flexDirection: 'column', gap: 2 }}
    >
      {cur && prev && cur.reason === 'better_view' && (
        <span>{t('history.betterView', { from: view(prev.viewPosition), to: view(cur.viewPosition) })}</span>
      )}
    </div>
  );
}

type Tab = 'conditions' | 'dynamics' | 'conclusion';
const TABS: Tab[] = ['conditions', 'dynamics', 'conclusion'];
const TAB_KEY = 'ms-study-tab';

function storedTab(): Tab {
  try {
    const v = window.sessionStorage.getItem(TAB_KEY);
    return TABS.includes(v as Tab) ? (v as Tab) : 'conditions';
  } catch {
    return 'conditions';
  }
}

function useStudyTab(): [Tab, (t: Tab) => void] {
  const [tab, setTab] = useState<Tab>(storedTab);
  const set = useCallback((next: Tab) => {
    setTab(next);
    try {
      window.sessionStorage.setItem(TAB_KEY, next);
    } catch {
      /* вибір діє до перезавантаження */
    }
  }, []);
  return [tab, set];
}

function changedCount(s: StudyDetail): number {
  return (s.dynamics?.rows ?? []).filter((r) => r.label !== 'unchanged' && r.label !== 'not_comparable')
    .length;
}

function Tabs({ s, tab, onTab }: { s: StudyDetail; tab: Tab; onTab: (t: Tab) => void }) {
  const { t } = useTranslation('study');
  const changes = changedCount(s);
  const disabled = (x: Tab) => x === 'dynamics' && !s.previous;
  const move = (dir: number) => {
    const enabled = TABS.filter((x) => !disabled(x));
    const next = enabled[(enabled.indexOf(tab) + dir + enabled.length) % enabled.length];
    onTab(next);
    document.getElementById(`study-tab-${next}`)?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label={t('results')}
      className="ms-ptabs"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(1);
        else if (e.key === 'ArrowLeft') move(-1);
      }}
    >
      {TABS.map((x) => {
        const off = disabled(x);
        const button = (
          <button
            key={x}
            type="button"
            role="tab"
            id={`study-tab-${x}`}
            aria-controls={`study-panel-${x}`}
            aria-selected={tab === x}
            aria-disabled={off || undefined}
            tabIndex={tab === x ? 0 : -1}
            className="ms-ptab"
            onClick={() => !off && onTab(x)}
          >
            {t(`tabs.${x}`)}
            {x === 'dynamics' && changes > 0 && (
              <span className="ms-ptab-count" aria-label={t('tabs.changes', { count: changes })}>
                {changes}
              </span>
            )}
          </button>
        );
        return off ? (
          <Tooltip key={x} label={t('tabs.noPrevious')} withArrow>
            {button}
          </Tooltip>
        ) : (
          button
        );
      })}
    </div>
  );
}

function ResultsPanel({
  s,
  cls,
  onSelect,
  heatmap,
}: {
  s: StudyDetail;
  cls: number | null;
  onSelect: (id: number) => void;
  heatmap: Prediction | null;
}) {
  const { t } = useTranslation('study');
  const api = useReview(s);
  const r = api.review;
  const editable = Boolean(r?.editable);
  const [stored, setTab] = useStudyTab();
  const tab: Tab = stored === 'dynamics' && !s.previous ? 'conditions' : stored;
  return (
    <>
      <div className="ms-panel-top">
        {r?.lock && !r.lock.mine && (
          <LockBanner
            login={r.lock.login}
            until={r.lock.until}
            busy={api.busy}
            onTakeOver={() => void api.takeOver()}
          />
        )}
        {r && !r.editable && !r.confirmed && !(r.lock && !r.lock.mine) && r.readOnlyReason && (
          <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t(`readOnly.${r.readOnlyReason}`)}</span>
        )}
        {s.newImagesAfterReview && (
          <NewImagesBanner count={s.newImagesAfterReview.count} at={s.newImagesAfterReview.at} />
        )}
        <TriageCard s={s} />
        <HistoryNote s={s} />
      </div>
      <Tabs s={s} tab={tab} onTab={setTab} />
      <div
        role="tabpanel"
        id={`study-panel-${tab}`}
        aria-labelledby={`study-tab-${tab}`}
        className="ms-panel-body"
      >
        {tab === 'conditions' && (
          <>
            {s.analysis ? (
              <ConditionsList
                predictions={s.analysis.predictions}
                noFindingRule={t('common:rules.noFindingCap')}
                selected={cls}
                onSelect={onSelect}
                review={{
                  verdicts: api.verdicts,
                  editable,
                  onVerdict: api.setVerdict,
                  onComment: api.setComment,
                }}
              />
            ) : (
              <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('dynamics.afterAnalysis')}</span>
            )}
            {s.demoTruth && <DemoTruthPanel t={s.demoTruth} />}
          </>
        )}
        {tab === 'dynamics' && <DynamicsCard s={s} />}
        {tab === 'conclusion' && <Conclusion s={s} api={api} />}
      </div>
      <ReviewActions s={s} api={api} heatmap={heatmap} />
    </>
  );
}

function OpacityGroup({ value, onChange }: { value: number; onChange: (o: number) => void }) {
  const { t } = useTranslation('study');
  return (
    <div role="group" aria-label={t('heatmap.opacity')} className="ms-seg">
      {OPACITIES.map((o) => (
        <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)}>
          {o === 0 ? t('heatmap.off') : `${Math.round(o * 100)}%`}
        </button>
      ))}
    </div>
  );
}

export function StudyPage() {
  const { t } = useTranslation('study');
  const { id } = useParams();
  const { data: s, isLoading, isError, error } = useStudy(id);
  const [view, setView] = useState<ViewState>(DEFAULT_VIEW);
  const [selected, setSelected] = useState<number | null | undefined>(undefined);
  const [opacity, setOpacity] = useState<number>(0.6);
  const [compare, setCompare] = useState(false);
  const onView = useCallback((v: ViewState) => setView(v), []);
  const modelDown = useModelDown();

  const cls = selected === undefined && s ? defaultClass(s) : (selected ?? null);
  const selectedPred = useMemo(() => s?.analysis?.predictions.find((p) => p.id === cls), [s, cls]);
  const studyId = s?.id;
  const prefetch = useMemo(
    () =>
      s?.analysis && !s.analysis.unreliable
        ? prefetchClasses(s.analysis.predictions, defaultClass(s), s.analysis.heatmapClasses ?? [])
        : [],
    [s],
  );
  useEffect(() => {
    if (!studyId || modelDown || !prefetch.length) return;
    void prefetchHeatmaps(prefetch.map((c) => heatmapUrl(studyId, c)));
  }, [studyId, modelDown, prefetch.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoading) {
    return (
      <div style={{ display: 'flex', height: '100vh' }} aria-busy="true" aria-label={t('loading')}>
        <div style={{ flex: 1, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Skeleton height={36} width="50%" />
          <Skeleton height={36} />
          <Skeleton style={{ flex: 1 }} />
        </div>
        <div
          style={{
            flex: '0 0 420px',
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 14,
            borderLeft: '1px solid var(--ms-border)',
          }}
        >
          <Skeleton height={90} />
          <Skeleton height={60} />
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} height={52} />
          ))}
        </div>
      </div>
    );
  }
  if (isError || !s) {
    return (
      <div style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <Link to="/">← {t('header.back')}</Link>
        <Alert color="red" title={t('openError')}>
          {error ? errorText(error) : t('common:errors.code.STUDY_NOT_FOUND')}
        </Alert>
      </div>
    );
  }

  const hasMask =
    Boolean(s.analysis) && cls !== null && (!modelDown || Boolean(s.analysis?.heatmapClasses?.includes(cls)));
  const showCompare = compare && Boolean(s.previous);
  const mapName =
    modelDown && !hasMask
      ? null
      : selectedPred
        ? className(selectedPred.name_en)
        : !s.analysis
          ? t('heatmap.afterAnalysis')
          : defaultClass(s) === null
            ? t('heatmap.noneShown')
            : t('heatmap.choose');

  return (
    <div className="ms-study">
      <Header s={s} />
      <div className="ms-study-body">
        <section aria-label={t('viewer.region')} className="ms-study-viewer">
          <div role="toolbar" aria-label={t('viewer.tools')} className="ms-viewer-bar">
            <Tooltip label={t('viewer.zoomIn')} withArrow>
              <button
                type="button"
                aria-label={t('viewer.zoomIn')}
                className="ms-tool"
                onClick={() => setView({ ...view, zoom: clampZoom(view.zoom * 1.25) })}
              >
                <ToolIcon circle d="M20 20l-4-4M11 8v6M8 11h6" />
              </button>
            </Tooltip>
            <Tooltip label={t('viewer.zoomOut')} withArrow>
              <button
                type="button"
                aria-label={t('viewer.zoomOut')}
                className="ms-tool"
                onClick={() => setView({ ...view, zoom: clampZoom(view.zoom / 1.25) })}
              >
                <ToolIcon circle d="M20 20l-4-4M8 11h6" />
              </button>
            </Tooltip>
            <button type="button" className="ms-tool" onClick={() => setView(DEFAULT_VIEW)}>
              {t('viewer.reset')}
            </button>
            <Popover position="bottom-start" withArrow shadow="md">
              <Popover.Target>
                <button
                  type="button"
                  aria-label={t('viewer.windowing')}
                  title={t('viewer.windowing')}
                  className="ms-tool"
                  data-active={view.brightness !== 1 || view.contrast !== 1 || undefined}
                >
                  <ToolIcon d="M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18" />
                </button>
              </Popover.Target>
              <Popover.Dropdown>
                <div style={{ width: 240, display: 'flex', flexDirection: 'column', gap: 14, padding: 4 }}>
                  <label style={{ fontSize: 13 }}>
                    {t('viewer.brightness', { pct: Math.round(view.brightness * 100) })}
                    <Slider
                      min={0.3}
                      max={2.5}
                      step={0.05}
                      value={view.brightness}
                      label={null}
                      onChange={(v) => setView({ ...view, brightness: v })}
                      aria-label={t('viewer.brightnessAria')}
                    />
                  </label>
                  <label style={{ fontSize: 13 }}>
                    {t('viewer.contrast', { pct: Math.round(view.contrast * 100) })}
                    <Slider
                      min={0.3}
                      max={3}
                      step={0.05}
                      value={view.contrast}
                      label={null}
                      onChange={(v) => setView({ ...view, contrast: v })}
                      aria-label={t('viewer.contrastAria')}
                    />
                  </label>
                </div>
              </Popover.Dropdown>
            </Popover>
            <Tooltip label={t('viewer.invert')} withArrow>
              <button
                type="button"
                aria-label={t('viewer.invert')}
                aria-pressed={view.invert}
                className="ms-tool"
                onClick={() => setView({ ...view, invert: !view.invert })}
              >
                <ToolIcon d="M4 4h16v16H4zM4 20L20 4" />
              </button>
            </Tooltip>
            {s.previous && (
              <Tooltip
                label={t('viewer.compareHint', {
                  when: timeLabel(s.previous.studyDate ?? s.previous.receivedAt),
                  number: s.previous.numberLabel,
                })}
                withArrow
              >
                <button
                  type="button"
                  aria-pressed={showCompare}
                  className="ms-tool"
                  onClick={() => setCompare(!compare)}
                >
                  {showCompare ? t('viewer.compareClose') : t('viewer.compare')}
                </button>
              </Tooltip>
            )}
            <div className="ms-map-ctl">
              {mapName === null ? (
                <span
                  className="ms-map-name"
                  data-testid="heatmap-unavailable"
                  style={{ color: 'var(--ms-high-fg)' }}
                >
                  {t('heatmap.modelDown')}
                </span>
              ) : (
                <span className="ms-map-name" data-testid="heatmap-name" title={mapName}>
                  <span className="ms-visually-hidden">{t('heatmap.label')} </span>
                  {mapName}
                </span>
              )}
              {mapName !== null && hasMask && <OpacityGroup value={opacity} onChange={setOpacity} />}
            </div>
          </div>

          <div className="ms-viewer-stage">
            {showCompare && s.previous && (
              <Viewer
                src={imageUrl(s.previous.id)}
                alt={t('viewer.previousAlt', { number: s.previous.numberLabel })}
                view={view}
                onView={onView}
                caption={t('viewer.previousCaption', {
                  when: timeLabel(s.previous.studyDate ?? s.previous.receivedAt),
                  number: s.previous.numberLabel,
                })}
              />
            )}
            <Viewer
              src={imageUrl(s.id)}
              alt={
                selectedPred
                  ? t('viewer.altHeatmap', { number: s.numberLabel, name: className(selectedPred.name_en) })
                  : t('viewer.alt', { number: s.numberLabel })
              }
              maskSrc={hasMask ? heatmapUrl(s.id, cls!) : null}
              maskOpacity={opacity}
              view={view}
              onView={onView}
              caption={
                showCompare
                  ? t('viewer.currentCaption', {
                      when: timeLabel(s.studyDate ?? s.receivedAt),
                      number: s.numberLabel,
                    })
                  : undefined
              }
              captionStrong
            />
          </div>
        </section>

        <aside aria-label={t('results')} className="ms-study-panel">
          <ResultsPanel s={s} cls={cls} onSelect={(i) => setSelected(i)} heatmap={selectedPred ?? null} />
        </aside>
      </div>
    </div>
  );
}
