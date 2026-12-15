import { useTranslation } from 'react-i18next';
import { Alert, Button, SegmentedControl } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { codedErrorText, errorText, uploadFiles, useUploadConfig, useUploads } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { LanguageSwitch } from '../components/LanguageSwitch';
import { Logo } from '../components/Logo';
import { ViewSwitch } from '../components/ViewSwitch';
import { PatientField } from '../components/uploads/PatientField';
import { CheckXrayNote, UploadReason, UploadStatus } from '../components/uploads/UploadStatus';
import { draftFields, hasErrors, localDate, validateDraft, type View } from '../lib/draft';
import { patientLabel, timeLabel } from '../lib/format';
import {
  type Bitmap,
  type CropRect,
  FULL,
  loadPhoto,
  rectFrom,
  rememberIds,
  render,
  rotatedSize,
  storedIds,
  toJpeg,
} from '../lib/photo';

function Editor({
  photo,
  busy,
  valid,
  onSend,
  onRetake,
  onCancel,
  children,
}: {
  photo: Bitmap;
  busy: boolean;
  valid: () => boolean;
  onSend: (blob: Blob) => void;
  onRetake: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('mobile');
  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState<CropRect>(FULL);
  const [cropping, setCropping] = useState(false);
  const [draft, setDraft] = useState<CropRect | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = rotatedSize(photo.width, photo.height, rotation);

  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const pre = render(photo, rotation, FULL, 900);
    c.width = pre.width;
    c.height = pre.height;
    c.getContext('2d')?.drawImage(pre, 0, 0);
  }, [photo, rotation]);

  const point = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const shown = draft ?? crop;
  const send = async () => {
    if (valid()) onSend(await toJpeg(render(photo, rotation, crop)));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="photo-editor">
      <div
        style={{
          position: 'relative',
          alignSelf: 'center',
          width: '100%',
          aspectRatio: `${size.w} / ${size.h}`,
          maxHeight: '55vh',
          overflow: 'hidden',
          borderRadius: 10,
          touchAction: cropping ? 'none' : 'auto',
        }}
        onPointerDown={(e) => {
          if (!cropping) return;
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          start.current = point(e);
          setDraft(null);
        }}
        onPointerMove={(e) => {
          if (!cropping || !start.current) return;
          setDraft(rectFrom(start.current, point(e), 0.001));
        }}
        onPointerUp={(e) => {
          if (!cropping || !start.current) return;
          const r = rectFrom(start.current, point(e));
          start.current = null;
          setDraft(null);
          if (r) {
            setCrop(r);
            setCropping(false);
          }
        }}
      >
        <canvas
          ref={canvas}
          aria-label={t('preview')}
          data-testid="photo-preview"
          data-rotation={rotation}
          style={{ width: '100%', height: '100%', borderRadius: 10, background: '#000', display: 'block' }}
        />
        {(shown !== FULL || cropping) && (
          <div
            data-testid="crop-rect"
            style={{
              position: 'absolute',
              left: `${shown.x * 100}%`,
              top: `${shown.y * 100}%`,
              width: `${shown.w * 100}%`,
              height: `${shown.h * 100}%`,
              border: '2px solid #F4CF73',
              boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)',
              boxSizing: 'border-box',
              pointerEvents: 'none',
              borderRadius: 4,
            }}
          />
        )}
      </div>
      {cropping && (
        <span style={{ color: 'var(--ms-muted)', fontSize: 13, textAlign: 'center' }}>{t('cropHint')}</span>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Button
          variant="default"
          size="lg"
          aria-label={t('rotateAria')}
          onClick={() => {
            setRotation((r) => (r + 90) % 360);
            setCrop(FULL);
          }}
        >
          {t('rotate')}
        </Button>
        {crop === FULL ? (
          <Button variant={cropping ? 'filled' : 'default'} size="lg" onClick={() => setCropping((c) => !c)}>
            {cropping ? t('cropCancel') : t('crop')}
          </Button>
        ) : (
          <Button variant="default" size="lg" onClick={() => setCrop(FULL)}>
            {t('noCrop')}
          </Button>
        )}
      </div>
      {children}
      <Button size="xl" loading={busy} onClick={() => void send()} data-testid="mobile-send">
        {t('send')}
      </Button>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Button variant="default" size="md" onClick={onRetake} disabled={busy} data-testid="mobile-retake">
          {t('retake')}
        </Button>
        <Button variant="subtle" size="md" onClick={onCancel} disabled={busy}>
          {t('common:actions.cancel')}
        </Button>
      </div>
    </div>
  );
}

export function MobilePage() {
  const { t } = useTranslation('mobile');
  const qc = useQueryClient();
  const { me, logout } = useAuth();
  const { data: cfg } = useUploadConfig();
  const { data: uploads } = useUploads('mobile');
  const [patient, setPatient] = useState('');
  const [view, setView] = useState<View>('auto');
  const [photo, setPhoto] = useState<Bitmap | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<string[]>([]);
  const [savedIds] = useState<string[]>(() => storedIds());
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const ids = [...sentIds, ...savedIds];
  const meta = { patient, view, sex: '' as const, birthYear: '', studyDate: localDate(), note: '' };
  const errors = validateDraft(meta, cfg?.maxUploadMb ?? 10);

  const pick = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    setError(null);
    try {
      setPhoto(await loadPhoto(f));
    } catch {
      setError(t('openError'));
    }
  };
  const sendPhoto = async (blob: Blob) => {
    setSending(true);
    setError(null);
    try {
      const res = await uploadFiles([blob], ['phone-photo.jpg'], draftFields(meta, 'mobile'));
      const it = res.items[0];
      if (it?.ok && it.upload) {
        setSentIds((all) => [it.upload!.id, ...all]);
        rememberIds([it.upload.id]);
        setPhoto(null);
        setShowErrors(false);
        await qc.invalidateQueries({ queryKey: ['uploads'] });
      } else setError(codedErrorText(it?.error));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  };
  const mine = (uploads ?? []).filter((u) => ids.includes(u.id));
  const patientError = showErrors && errors.patient ? t(`upload:draft.err.${errors.patient}`) : null;

  return (
    <div
      data-testid="mobile-page"
      style={{
        maxWidth: 480,
        width: '100%',
        minWidth: 0,
        margin: '0 auto',
        minHeight: 'calc(100vh - var(--ms-demo-h))',
        overflowWrap: 'anywhere',
        boxSizing: 'border-box',
        padding: '24px 20px',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        fontSize: 15,
      }}
    >
      <header style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Logo size={28} />
        <div style={{ display: 'flex', flexDirection: 'column', flex: '1 1 120px', minWidth: 0 }}>
          <span style={{ fontWeight: 700 }}>{t('title')}</span>
          <span style={{ color: 'var(--ms-muted)', fontSize: 12, overflowWrap: 'anywhere' }}>
            {me?.user.roles.map((r) => t(`common:roles.${r}`)).join(', ')} · {me?.user.login}
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
          <LanguageSwitch size="xs" />
          <Button variant="subtle" size="xs" onClick={() => void logout()}>
            {t('common:actions.signOut')}
          </Button>
        </div>
      </header>

      {photo ? (
        <Editor
          key={String(photo.width) + String(photo.height) + String(sentIds.length)}
          photo={photo}
          busy={sending}
          valid={() => {
            setShowErrors(true);
            return !hasErrors(errors);
          }}
          onRetake={() => camera.current?.click()}
          onCancel={() => setPhoto(null)}
          onSend={(blob) => void sendPhoto(blob)}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="mobile-form">
            <PatientField
              size="lg"
              label={t('patient')}
              placeholder={t('patientPlaceholder')}
              value={patient}
              onChange={setPatient}
              error={patientError}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{ fontSize: 14, fontWeight: 500 }}>{t('upload:draft.view')}</span>
              <SegmentedControl
                fullWidth
                size="md"
                value={view}
                onChange={(v) => setView(v as View)}
                data={[
                  { value: 'PA', label: 'PA' },
                  { value: 'AP', label: 'AP' },
                  { value: 'auto', label: t('upload:draft.viewAuto') },
                ]}
                aria-label={t('upload:draft.view')}
              />
            </div>
          </div>
        </Editor>
      ) : (
        <>
          <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('steps')}</span>
          <button
            type="button"
            onClick={() => camera.current?.click()}
            style={{
              height: 120,
              borderRadius: 16,
              border: 0,
              background: 'var(--mantine-primary-color-filled)',
              color: 'var(--mantine-primary-color-contrast)',
              font: 'inherit',
              fontSize: 18,
              fontWeight: 700,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              cursor: 'pointer',
            }}
          >
            <svg
              width="34"
              height="34"
              viewBox="0 0 24 24"
              aria-hidden
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
            >
              <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            {t('camera')}
          </button>
          <Button variant="default" size="lg" h={52} onClick={() => gallery.current?.click()}>
            {t('gallery')}
          </Button>
          <div
            style={{
              background: 'var(--ms-surface)',
              border: '1px solid var(--ms-border)',
              borderRadius: 12,
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              fontSize: 13,
              color: 'var(--ms-text-soft)',
            }}
          >
            <span style={{ fontWeight: 600, color: 'var(--ms-text)' }}>{t('tipTitle')}</span>
            <span>{t('tip')}</span>
          </div>
        </>
      )}
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label={t('cameraAria')}
        data-testid="camera-input"
        onChange={(e) => {
          void pick(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={gallery}
        type="file"
        accept="image/*"
        hidden
        aria-label={t('galleryAria')}
        data-testid="gallery-input"
        onChange={(e) => {
          void pick(e.target.files);
          e.target.value = '';
        }}
      />

      {error && (
        <Alert color="red" variant="light" data-testid="mobile-error">
          {error}
        </Alert>
      )}

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }} aria-label={t('sent')}>
        <span style={{ fontWeight: 600, fontSize: 14 }}>{t('sent')}</span>
        {mine.length === 0 && (
          <span style={{ color: 'var(--ms-muted)', fontSize: 13 }}>{t('sentEmpty')}</span>
        )}
        {mine.map((u) => (
          <div
            key={u.id}
            data-testid="mobile-upload"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              minWidth: 0,
              background: 'var(--ms-surface)',
              border: '1px solid var(--ms-border)',
              borderRadius: 10,
              padding: 12,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px' }}>
              <span
                style={{ flex: '1 1 auto', minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: '0 8px' }}
              >
                <span style={{ fontWeight: 600, whiteSpace: 'nowrap' }} data-testid="mobile-upload-number">
                  {patientLabel(u.patientCode)}
                  {u.numberLabel ? ` · ${u.numberLabel}` : ''}
                </span>
                <span
                  style={{
                    color: 'var(--ms-muted)',
                    fontSize: 12,
                    whiteSpace: 'nowrap',
                    alignSelf: 'center',
                  }}
                >
                  {timeLabel(u.createdAt)}
                </span>
              </span>
              <UploadStatus u={u} short mobile />
            </div>
            <UploadReason u={u} />
            <CheckXrayNote u={u} />
          </div>
        ))}
      </section>
      <span style={{ color: 'var(--ms-faint)', fontSize: 12, textAlign: 'center' }}>
        {t('doctorOnly')} {t('common:disclaimer')}
      </span>
      <ViewSwitch to="full" />
    </div>
  );
}
