import { createHmac } from 'node:crypto';

export function normalizePatientName(name: string): string {
  return name
    .normalize('NFC')
    .toLocaleLowerCase('uk')
    .replace(/[\s.,'’ʼ`-]+/g, ' ')
    .trim();
}

export function patientNameHash(secret: string, name: string): string {
  return createHmac('sha256', secret)
    .update(`name:${normalizePatientName(name)}`, 'utf8')
    .digest('hex');
}

export function patientIdHash(
  secret: string,
  patientId: string | null | undefined,
  studyInstanceUid: string,
): string {
  const id = (patientId ?? '').trim();
  const key = id ? `pid:${id}` : `study:${studyInstanceUid}`;
  return createHmac('sha256', secret).update(key, 'utf8').digest('hex');
}
