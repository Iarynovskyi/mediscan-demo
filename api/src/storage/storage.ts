import { createHash } from 'node:crypto';

export const OBJECT_STORAGE = Symbol('OBJECT_STORAGE');

export interface StoredObjectInfo {
  key: string;
  sizeBytes: number;
  sha256: string;
  contentType: string;
}

/**
 * Сховище знімків, теплових карт і PDF. У лікарні — Orthanc / PACS, у хмарному демо — S3-сумісний бакет (B2).
 * Бакет приватний: клієнт отримує лише короткоживучі підписані посилання.
 */
export interface ObjectStorage {
  put(key: string, body: Buffer, contentType: string): Promise<StoredObjectInfo>;
  get(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  delete(keys: string[]): Promise<void>;
  signedUrl(key: string, opts?: { ttlSec?: number; downloadName?: string }): Promise<string>;
  ping(): Promise<void>;
}

export function describe(key: string, body: Buffer, contentType: string): StoredObjectInfo {
  return {
    key,
    sizeBytes: body.length,
    sha256: createHash('sha256').update(body).digest('hex'),
    contentType,
  };
}

export const keys = {
  image: (studyId: string, ext: 'png' | 'jpg') => `studies/${studyId}/image.${ext}`,
  heatmap: (studyId: string, analysisId: string, classId: number) =>
    `studies/${studyId}/heatmaps/${analysisId}/${classId}.png`,
  report: (studyId: string, variant: string) => `studies/${studyId}/reports/${variant}.pdf`,
  studyPrefix: (studyId: string) => `studies/${studyId}/`,
};
