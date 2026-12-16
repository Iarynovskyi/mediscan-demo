import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, codedErrorText, errorText, uploadFiles } from '../../api/client';
import { discardPhoneDraft, phoneDraftBlob, submitPhoneDraft, usePhoneDrafts } from '../../api/handoff';
import {
  applyPatientToAll,
  type Draft,
  draftFields,
  hasErrors,
  newDraft,
  validateDraft,
} from '../../lib/draft';
import i18n from '../../i18n';
import { releasePreview, rotatedBlob } from '../../lib/photo';

export interface SendResult {
  sent: Draft[];
  failed: number;
  stopped: string | null;
}

export async function sendDraft(
  d: Draft,
  device: 'desktop' | 'mobile',
): Promise<Pick<Draft, 'state' | 'error' | 'uploadId' | 'studyId'>> {
  const blob = await rotatedBlob(d.file, d.rotation);
  const name = d.rotation ? d.name.replace(/\.\w+$/, '') + '.jpg' : d.name;
  const res = d.remoteId
    ? await submitPhoneDraft(d.remoteId, draftFields(d, 'mobile'), d.rotation ? blob : null)
    : await uploadFiles([blob], [name], draftFields(d, device));
  const it = res.items[0];
  if (it?.ok && it.upload)
    return { state: 'sent', error: null, uploadId: it.upload.id, studyId: it.upload.studyId };
  return { state: 'error', error: codedErrorText(it?.error), uploadId: null, studyId: null };
}

export function useDrafts(maxMb: number) {
  const qc = useQueryClient();
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const patch = (key: string, p: Partial<Draft>) =>
    setDrafts((all) => all.map((d) => (d.key === key ? { ...d, ...p } : d)));

  const seen = useRef(new Set<Blob>());
  useEffect(() => {
    const own = seen.current;
    return () => own.forEach(releasePreview);
  }, []);
  const add = useCallback((files: File[]) => {
    files.forEach((f) => seen.current.add(f));
    setDrafts((all) => [...all, ...files.map((f) => newDraft(f, f.name))]);
  }, []);

  const phone = usePhoneDrafts();
  const known = useRef(new Set<string>());
  useEffect(() => {
    for (const r of phone.data ?? []) {
      if (known.current.has(r.id)) continue;
      known.current.add(r.id);
      void phoneDraftBlob(r.id)
        .then((blob) => {
          seen.current.add(blob);
          const time = new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
          const d = { ...newDraft(blob, `${i18n.t('upload:phone.draftName', { time })}`), remoteId: r.id };
          setDrafts((all) => [...all, d]);
        })
        .catch(() => known.current.delete(r.id));
    }
  }, [phone.data]);

  const remove = (key: string) =>
    setDrafts((all) => {
      const gone = all.find((d) => d.key === key);
      if (gone) {
        releasePreview(gone.file);
        if (gone.remoteId && gone.state !== 'sent')
          void discardPhoneDraft(gone.remoteId).catch(() => undefined);
      }
      return all.filter((d) => d.key !== key);
    });
  const rotate = (key: string) =>
    setDrafts((all) => all.map((d) => (d.key === key ? { ...d, rotation: (d.rotation + 90) % 360 } : d)));
  const fillAll = (key: string) =>
    setDrafts((all) => {
      const from = all.find((d) => d.key === key);
      return from ? applyPatientToAll(all, from) : all;
    });

  const pending = drafts.filter((d) => d.state !== 'sent');
  const errorsOf = (d: Draft) => validateDraft(d, maxMb);

  const submitAll = async (): Promise<SendResult | null> => {
    const list = drafts.filter((d) => d.state !== 'sent');
    if (!list.length) return null;
    if (list.some((d) => hasErrors(validateDraft(d, maxMb)))) {
      setShowErrors(true);
      return null;
    }
    setBusy(true);
    setDrafts((all) => all.map((d) => (d.state === 'sent' ? d : { ...d, state: 'queued', error: null })));
    const sent: Draft[] = [];
    let failed = 0;
    let stopped: string | null = null;
    for (const d of list) {
      if (stopped) break;
      patch(d.key, { state: 'sending' });
      try {
        const r = await sendDraft(d, 'desktop');
        patch(d.key, r);
        if (r.state === 'sent') sent.push({ ...d, ...r });
        else failed++;
      } catch (e) {
        const msg = errorText(e);
        patch(d.key, { state: 'error', error: msg });
        failed++;
        if (e instanceof ApiError && (e.status === 429 || e.code === 'NETWORK')) stopped = msg;
      }
    }
    if (stopped) setDrafts((all) => all.map((d) => (d.state === 'queued' ? { ...d, state: 'draft' } : d)));
    setBusy(false);
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['uploads'] }),
      qc.invalidateQueries({ queryKey: ['studies'] }),
      qc.invalidateQueries({ queryKey: ['phone-drafts'] }),
    ]);
    return { sent, failed, stopped };
  };

  return { drafts, pending, busy, showErrors, add, patch, remove, rotate, fillAll, submitAll, errorsOf };
}
