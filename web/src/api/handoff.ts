import { useQuery } from '@tanstack/react-query';

import { apiFetch, getJson, send, sendForm, type UploadFields } from './client';
import type { UploadItemResult } from './types';

export interface HandoffCode {
  id: string;
  token: string;
  expiresAt: string;
}

export type HandoffState = 'waiting' | 'connected' | 'disconnected' | 'expired';

export interface HandoffStatus {
  id: string;
  state: HandoffState;
  expiresAt: string;
  device: string | null;
  connectedAt: string | null;
}

export interface PhoneDraft {
  id: string;
  createdAt: string;
  kind: 'jpeg' | 'png';
  sizeBytes: number;
  expiresAt: string;
}

export interface CaptureSession {
  login: string;
  csrfToken: string;
  expiresAt: number;
  sent?: number;
}

export const PHONE_DRAFTS_KEY = ['phone-drafts'] as const;

export function connectUrl(token: string, origin: string = window.location.origin): string {
  return `${new URL('/m/connect', origin).toString()}#${token}`;
}

export const createHandoff = () => send<HandoffCode>('POST', '/api/handoff');
export const handoffStatus = (id: string) => getJson<HandoffStatus>(`/api/handoff/${id}`);
export const disconnectPhone = (id: string) => send<void>('DELETE', `/api/handoff/devices/${id}`);

export function usePhoneDrafts(enabled = true) {
  return useQuery({
    queryKey: PHONE_DRAFTS_KEY,
    queryFn: () => getJson<PhoneDraft[]>('/api/drafts'),
    enabled,
  });
}

export async function phoneDraftBlob(id: string): Promise<Blob> {
  return (await apiFetch(`/api/drafts/${id}/image`)).blob();
}

export function submitPhoneDraft(
  id: string,
  f: UploadFields,
  rotated: Blob | null,
): Promise<{ items: UploadItemResult[] }> {
  const form = new FormData();
  for (const [k, v] of Object.entries(f)) if (v) form.append(k, v);
  if (rotated) form.append('file', rotated, 'photo.jpg');
  return sendForm(`/api/drafts/${id}/submit`, form);
}

export const discardPhoneDraft = (id: string) => send<void>('DELETE', `/api/drafts/${id}`);

export async function redeemHandoff(token: string): Promise<CaptureSession> {
  const res = await apiFetch(
    '/api/handoff/redeem',
    {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    },
    false,
  );
  return (await res.json()) as CaptureSession;
}

export async function captureMe(): Promise<CaptureSession> {
  const res = await apiFetch('/api/capture/me', { headers: { Accept: 'application/json' } }, false);
  return (await res.json()) as CaptureSession;
}

export async function sendCapturePhoto(photo: Blob, csrf: string): Promise<PhoneDraft> {
  const form = new FormData();
  form.append('file', photo, 'photo.jpg');
  const res = await apiFetch(
    '/api/capture/photos',
    { method: 'POST', headers: { Accept: 'application/json', 'X-CSRF-Token': csrf }, body: form },
    false,
  );
  return (await res.json()) as PhoneDraft;
}
