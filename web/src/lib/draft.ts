import type { UploadFields } from '../api/client';

export type View = 'auto' | 'PA' | 'AP';
export type Sex = '' | 'F' | 'M';
export type DraftState = 'draft' | 'queued' | 'sending' | 'sent' | 'error';

export interface DraftMeta {
  patient: string;
  sex: Sex;
  birthYear: string;
  view: View;
  studyDate: string;
  note: string;
}

export interface Draft extends DraftMeta {
  key: string;
  file: Blob;
  name: string;
  rotation: number;
  state: DraftState;
  error: string | null;
  uploadId: string | null;
  studyId: string | null;
  remoteId: string | null;
}

export type DraftField = 'patient' | 'birthYear' | 'studyDate' | 'note' | 'file';
export type DraftErrors = Partial<Record<DraftField, string>>;

export const NOTE_MAX = 500;
const CODE_RE = /^\s*(?:[ПпPp]\s*-?\s*)?№?\s*0*\d{1,9}\s*$/;

export function isPatientCode(v: string): boolean {
  return CODE_RE.test(v);
}

export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

let seq = 0;

export function newDraft(file: Blob, name: string, now = new Date()): Draft {
  return {
    key: `d${++seq}`,
    file,
    name,
    rotation: 0,
    patient: '',
    sex: '',
    birthYear: '',
    view: 'auto',
    studyDate: localDate(now),
    note: '',
    state: 'draft',
    error: null,
    uploadId: null,
    studyId: null,
    remoteId: null,
  };
}

export function validateDraft(d: DraftMeta & { file?: Blob }, maxMb: number, now = new Date()): DraftErrors {
  const e: DraftErrors = {};
  const patient = d.patient.trim();
  if (!patient) e.patient = 'required';
  else if (/^\s*[ПпPp№]?\s*-?\s*\d/.test(patient) && !isPatientCode(patient)) e.patient = 'badCode';
  else if (!isPatientCode(patient) && patient.length < 2) e.patient = 'tooShort';
  const year = now.getFullYear();
  if (d.birthYear.trim()) {
    const y = Number(d.birthYear);
    if (!/^\d{4}$/.test(d.birthYear.trim()) || y < 1900 || y > year) e.birthYear = 'birthYear';
  }
  if (d.studyDate) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(d.studyDate) ||
      d.studyDate > localDate(now) ||
      d.studyDate < '1900-01-01'
    )
      e.studyDate = 'studyDate';
    else if (!e.birthYear && d.birthYear.trim() && Number(d.studyDate.slice(0, 4)) < Number(d.birthYear))
      e.studyDate = 'beforeBirth';
  }
  if (d.note.length > NOTE_MAX) e.note = 'note';
  if (d.file && d.file.size > maxMb * 1024 * 1024) e.file = 'tooLarge';
  return e;
}

export const hasErrors = (e: DraftErrors) => Object.keys(e).length > 0;

export function applyPatientToAll<T extends DraftMeta & { state: DraftState }>(
  list: T[],
  from: DraftMeta,
): T[] {
  return list.map((d) =>
    d.state === 'sent' ? d : { ...d, patient: from.patient, sex: from.sex, birthYear: from.birthYear },
  );
}

export function draftFields(d: DraftMeta, device: 'desktop' | 'mobile'): UploadFields {
  const patient = d.patient.replace(/\s+/g, ' ').trim();
  const code = isPatientCode(patient);
  return {
    ...(code ? { patientCode: patient } : { patientName: patient }),
    ...(d.sex ? { sex: d.sex } : {}),
    ...(d.birthYear.trim() ? { birthYear: d.birthYear.trim() } : {}),
    ...(d.studyDate ? { studyDate: d.studyDate } : {}),
    ...(d.note.trim() ? { note: d.note.trim() } : {}),
    view: d.view,
    device,
  };
}
