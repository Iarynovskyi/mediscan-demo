import { apiError, type ApiErrorBody } from '../common/api-error';
import { patientNameHash } from '../patients/pseudonym';

export interface UploadMetaInput {
  patientCode?: string;
  patientName?: string;
  sex?: 'F' | 'M';
  birthYear?: number;
  studyDate?: string;
  note?: string;
}

export interface UploadMeta {
  patientCode: string | null;
  patientName: string | null;
  sex: 'F' | 'M' | null;
  birthYear: number | null;
  studyDate: Date | null;
  note: string | null;
}

export function normalizePatientCode(raw: string | undefined): string | null {
  const m = /^\s*(?:[ПпPp]\s*-?\s*)?№?\s*0*(\d{1,9})\s*$/.exec(raw ?? '');
  return m ? `П-${m[1].padStart(4, '0')}` : null;
}

export function parseUploadMeta(form: UploadMetaInput, now = new Date()): UploadMeta | ApiErrorBody {
  const code = form.patientCode?.trim() || null;
  const name = form.patientName?.replace(/\s+/g, ' ').trim() || null;
  if (!code && !name) return apiError('UPLOAD_PATIENT_REQUIRED', 'Enter the patient number (P-0042) or name');
  const normCode = code ? normalizePatientCode(code) : null;
  if (code && !normCode) return apiError('UPLOAD_BAD_PATIENT_CODE', 'Patient number looks like P-0042');
  const year = now.getFullYear();
  if (form.birthYear !== undefined && (form.birthYear < 1900 || form.birthYear > year))
    return apiError('UPLOAD_BAD_BIRTH_YEAR', `Birth year is between 1900 and ${year}`, { max: year });
  let studyDate: Date | null = null;
  if (form.studyDate) {
    studyDate = new Date(`${form.studyDate}T00:00:00Z`);
    const tomorrow = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    if (
      Number.isNaN(studyDate.getTime()) ||
      studyDate.getUTCFullYear() < 1900 ||
      studyDate.getTime() > tomorrow
    )
      return apiError('UPLOAD_BAD_STUDY_DATE', 'The image date cannot be in the future');
    if (form.birthYear !== undefined && studyDate.getUTCFullYear() < form.birthYear)
      return apiError('UPLOAD_BAD_STUDY_DATE', 'The image date is before the birth year');
  }
  return {
    patientCode: normCode,
    patientName: normCode ? null : name,
    sex: form.sex ?? null,
    birthYear: form.birthYear ?? null,
    studyDate,
    note: form.note?.trim() || null,
  };
}

export function displayNameOf(name: string): string {
  return name.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, 120);
}

export function isApiErrorBody(v: UploadMeta | ApiErrorBody): v is ApiErrorBody {
  return 'code' in v && 'message' in v;
}

interface PatientRow {
  id: string;
  code: string;
  sex: string | null;
  birthYear: number | null;
  displayName: string | null;
}

export interface PatientStore {
  findByCode(code: string): Promise<PatientRow | null>;
  findByHash(idHash: string): Promise<PatientRow | null>;
  create(data: {
    idHash: string;
    sex: string | null;
    birthYear: number | null;
    displayName: string;
  }): Promise<PatientRow>;
  update(id: string, data: { sex?: string; birthYear?: number; displayName?: string }): Promise<PatientRow>;
}

export type ResolvedPatient =
  { patient: PatientRow; created: boolean } | { error: ApiErrorBody; status: 404 };

export async function resolvePatient(
  store: PatientStore,
  secret: string,
  meta: UploadMeta,
): Promise<ResolvedPatient> {
  let patient: PatientRow | null;
  let created = false;
  if (meta.patientCode) {
    patient = await store.findByCode(meta.patientCode);
    if (!patient)
      return {
        status: 404,
        error: apiError('UPLOAD_PATIENT_NOT_FOUND', `Patient ${meta.patientCode} is not in the system`, {
          code: meta.patientCode,
        }),
      };
  } else {
    const idHash = patientNameHash(secret, meta.patientName!);
    patient = await store.findByHash(idHash);
    if (!patient) {
      patient = await store.create({
        idHash,
        sex: meta.sex,
        birthYear: meta.birthYear,
        displayName: displayNameOf(meta.patientName!),
      });
      created = true;
    }
  }
  const fill: { sex?: string; birthYear?: number; displayName?: string } = {};
  if (!patient.displayName && meta.patientName) fill.displayName = displayNameOf(meta.patientName);
  if (!patient.sex && meta.sex) fill.sex = meta.sex;
  if (!patient.birthYear && meta.birthYear) fill.birthYear = meta.birthYear;
  if (!created && Object.keys(fill).length) patient = await store.update(patient.id, fill);
  return { patient, created };
}
