import { useTranslation } from 'react-i18next';
import { Button, Loader } from '@mantine/core';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { lutTables } from '../../lib/palette';

export interface ViewState {
  zoom: number;
  panX: number;
  panY: number;
  brightness: number;
  contrast: number;
  invert: boolean;
}

export const DEFAULT_VIEW: ViewState = {
  zoom: 1,
  panX: 0,
  panY: 0,
  brightness: 1,
  contrast: 1,
  invert: false,
};
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 8;

export const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

export function zoomAt(
  v: ViewState,
  nextZoom: number,
  mx: number,
  my: number,
  box: { w: number; h: number },
  nat: { w: number; h: number },
): ViewState {
  const fit = Math.min(box.w / nat.w, box.h / nat.h);
  const s0 = fit * v.zoom;
  const s1 = fit * nextZoom;
  const x0 = (box.w - nat.w * s0) / 2 + v.panX;
  const y0 = (box.h - nat.h * s0) / 2 + v.panY;
  const cx = (mx - x0) / s0;
  const cy = (my - y0) / s0;
  const x1 = mx - cx * s1;
  const y1 = my - cy * s1;
  return { ...v, zoom: nextZoom, panX: x1 - (box.w - nat.w * s1) / 2, panY: y1 - (box.h - nat.h * s1) / 2 };
}

const [LUT_R, LUT_G, LUT_B, LUT_A] = lutTables();

function pinchOf(points: Map<number, { x: number; y: number }>, r: DOMRect) {
  const [a, b] = [...points.values()];
  return {
    dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    cx: (a.x + b.x) / 2 - r.left,
    cy: (a.y + b.y) / 2 - r.top,
  };
}

function HeatmapFilter({ id }: { id: string }) {
  return (
    <svg aria-hidden width="0" height="0" style={{ position: 'absolute' }}>
      <filter id={id} colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1 0 0 0 0" />
        <feComponentTransfer>
          <feFuncR type="discrete" tableValues={LUT_R} />
          <feFuncG type="discrete" tableValues={LUT_G} />
          <feFuncB type="discrete" tableValues={LUT_B} />
          <feFuncA type="discrete" tableValues={LUT_A} />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

interface Props {
  src: string;
  alt: string;
  maskSrc?: string | null;
  maskOpacity?: number;
  view: ViewState;
  onView: (v: ViewState) => void;
  caption?: string;
  captionStrong?: boolean;
}

export function Viewer({ src, alt, maskSrc, maskOpacity = 0, view, onView, caption, captionStrong }: Props) {
  const { t } = useTranslation('study');
  const box = useRef<HTMLDivElement>(null);
  const filterId = `ms-heat-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [error, setError] = useState(false);
  const [readyMask, setReadyMask] = useState<string | null>(null);
  const [maskError, setMaskError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const maskUrl = maskSrc ? (retry ? `${maskSrc}&retry=${retry}` : maskSrc) : null;
  const maskLoading = Boolean(
    maskUrl && nat && maskOpacity > 0 && readyMask !== maskUrl && maskError !== maskUrl,
  );
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const apply = useCallback(
    (v: ViewState) => {
      viewRef.current = v;
      onView(v);
    },
    [onView],
  );

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = box.current;
    if (!el || !nat) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const next = clampZoom(v.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
      apply(zoomAt(v, next, e.clientX - r.left, e.clientY - r.top, { w: r.width, h: r.height }, nat));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [nat, apply]);

  const release = (id: number) => {
    pointers.current.delete(id);
    if (pointers.current.size < 2) pinch.current = null;
    const [rest] = pointers.current.values();
    if (rest) {
      const v = viewRef.current;
      drag.current = { x: rest.x, y: rest.y, panX: v.panX, panY: v.panY };
      return;
    }
    drag.current = null;
    setDragging(false);
  };

  const fit = nat && size.w && size.h ? Math.min(size.w / nat.w, size.h / nat.h) : 0;
  const scale = fit * view.zoom;
  const left = nat ? (size.w - nat.w * scale) / 2 + view.panX : 0;
  const top = nat ? (size.h - nat.h * scale) / 2 + view.panY : 0;
  const filter = `brightness(${view.brightness}) contrast(${view.contrast})${view.invert ? ' invert(1)' : ''}`;

  return (
    <figure
      style={{
        margin: 0,
        flex: '1 1 0',
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      {caption && (
        <figcaption
          style={{
            fontSize: 13,
            color: captionStrong ? 'var(--ms-text)' : 'var(--ms-muted)',
            fontWeight: captionStrong ? 600 : 400,
          }}
        >
          {caption}
        </figcaption>
      )}
      <HeatmapFilter id={filterId} />
      <div
        ref={box}
        className="ms-viewer"
        role="img"
        aria-label={t('viewer.aria', { alt })}
        aria-keyshortcuts="+ - 0 I ArrowUp ArrowDown ArrowLeft ArrowRight"
        tabIndex={0}
        onKeyDown={(e) => {
          const v = viewRef.current;
          const step = 40;
          const keys: Record<string, () => ViewState> = {
            '+': () => ({ ...v, zoom: clampZoom(v.zoom * 1.25) }),
            '=': () => ({ ...v, zoom: clampZoom(v.zoom * 1.25) }),
            '-': () => ({ ...v, zoom: clampZoom(v.zoom / 1.25) }),
            '0': () => ({ ...DEFAULT_VIEW }),
            i: () => ({ ...v, invert: !v.invert }),
            I: () => ({ ...v, invert: !v.invert }),
            ArrowLeft: () => ({ ...v, panX: v.panX + step }),
            ArrowRight: () => ({ ...v, panX: v.panX - step }),
            ArrowUp: () => ({ ...v, panY: v.panY + step }),
            ArrowDown: () => ({ ...v, panY: v.panY - step }),
          };
          const f = keys[e.key];
          if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
          e.preventDefault();
          onView(f());
        }}
        style={{
          flex: 1,
          minHeight: 320,
          cursor: dragging ? 'grabbing' : 'grab',
          borderRadius: 6,
          touchAction: 'none',
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            /* вказівник уже відпущено */
          }
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pointers.current.size === 2) {
            drag.current = null;
            pinch.current = pinchOf(pointers.current, e.currentTarget.getBoundingClientRect());
            return;
          }
          const v = viewRef.current;
          drag.current = { x: e.clientX, y: e.clientY, panX: v.panX, panY: v.panY };
          setDragging(true);
        }}
        onPointerMove={(e) => {
          if (!pointers.current.has(e.pointerId)) return;
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const p = pinch.current;
          if (p && pointers.current.size >= 2 && nat) {
            const r = e.currentTarget.getBoundingClientRect();
            const next = pinchOf(pointers.current, r);
            const v = viewRef.current;
            const zoomed = zoomAt(
              v,
              clampZoom((v.zoom * next.dist) / p.dist),
              next.cx,
              next.cy,
              { w: r.width, h: r.height },
              nat,
            );
            apply({ ...zoomed, panX: zoomed.panX + next.cx - p.cx, panY: zoomed.panY + next.cy - p.cy });
            pinch.current = next;
            return;
          }
          const d = drag.current;
          if (!d) return;
          apply({ ...viewRef.current, panX: d.panX + e.clientX - d.x, panY: d.panY + e.clientY - d.y });
        }}
        onPointerUp={(e) => release(e.pointerId)}
        onPointerCancel={(e) => release(e.pointerId)}
        onDoubleClick={() => onView({ ...view, zoom: 1, panX: 0, panY: 0 })}
      >
        <div
          className="ms-viewer-content"
          style={{
            width: nat?.w ?? 0,
            height: nat?.h ?? 0,
            transform: `translate(${left}px, ${top}px) scale(${scale || 0})`,
          }}
        >
          <img
            src={src}
            alt=""
            draggable={false}
            style={{ filter }}
            onLoad={(e) => {
              setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight });
              setError(false);
            }}
            onError={() => setError(true)}
          />
          {maskUrl && (
            <img
              key={maskUrl}
              src={maskUrl}
              alt=""
              aria-hidden
              draggable={false}
              data-testid="heatmap-mask"
              onLoad={() => {
                setReadyMask(maskUrl);
                setMaskError(null);
              }}
              onError={() => setMaskError(maskUrl)}
              style={{
                filter: `url(#${filterId})`,
                opacity: readyMask === maskUrl ? maskOpacity : 0,
                transition: 'opacity 120ms',
                pointerEvents: 'none',
              }}
            />
          )}
        </div>
        {!nat && !error && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Loader size="sm" />
          </div>
        )}
        {error && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--ms-muted)',
            }}
          >
            {t('viewer.loadError')}
          </div>
        )}
        {maskLoading && (
          <div className="ms-mask-state" role="status" data-testid="mask-loading">
            <Loader size="sm" />
            {t('viewer.maskLoading')}
          </div>
        )}
        {maskUrl && maskError === maskUrl && (
          <div className="ms-mask-state" role="alert" data-testid="mask-error">
            {t('viewer.maskError')}
            <Button size="compact-sm" variant="default" onClick={() => setRetry((n) => n + 1)}>
              {t('viewer.maskRetry')}
            </Button>
          </div>
        )}
        {nat && (
          <span style={{ position: 'absolute', right: 10, bottom: 8, fontSize: 12, color: '#8C96A5' }}>
            {Math.round(view.zoom * 100)}%
          </span>
        )}
      </div>
    </figure>
  );
}
