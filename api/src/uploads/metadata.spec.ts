import { normalizePatientName, patientNameHash } from '../patients/pseudonym';
import { isApiErrorBody, parseUploadMeta, type PatientStore, resolvePatient } from './metadata';

const NOW = new Date('2026-12-16T10:00:00Z');
const SECRET = 'test-secret-0123456789';

describe('метадані завантаження', () => {
  it('обов’язковий лише пацієнт', () => {
    const r = parseUploadMeta({}, NOW);
    expect(isApiErrorBody(r) && r.code).toBe('UPLOAD_PATIENT_REQUIRED');
    const ok = parseUploadMeta({ patientName: '  Тест   Пацієнт ' }, NOW);
    expect(ok).toMatchObject({ patientCode: null, patientName: 'Тест Пацієнт', studyDate: null, note: null });
  });

  it('код нормалізується; неправильний код, рік народження, дата в майбутньому: помилки', () => {
    expect(parseUploadMeta({ patientCode: 'p-42' }, NOW)).toMatchObject({ patientCode: 'П-0042' });
    const codeAndName = parseUploadMeta({ patientCode: 'П-0042', patientName: 'Іван' }, NOW);
    expect(codeAndName).toMatchObject({ patientCode: 'П-0042', patientName: null });
    const errs = [
      parseUploadMeta({ patientCode: 'abc' }, NOW),
      parseUploadMeta({ patientName: 'Іван', birthYear: 1899 }, NOW),
      parseUploadMeta({ patientName: 'Іван', birthYear: 2027 }, NOW),
      parseUploadMeta({ patientName: 'Іван', studyDate: '2026-12-18' }, NOW),
      parseUploadMeta({ patientName: 'Іван', studyDate: '2026-02-30x' }, NOW),
      parseUploadMeta({ patientName: 'Іван', birthYear: 1990, studyDate: '1980-01-01' }, NOW),
    ].map((r) => (isApiErrorBody(r) ? r.code : 'ok'));
    expect(errs).toEqual([
      'UPLOAD_BAD_PATIENT_CODE',
      'UPLOAD_BAD_BIRTH_YEAR',
      'UPLOAD_BAD_BIRTH_YEAR',
      'UPLOAD_BAD_STUDY_DATE',
      'UPLOAD_BAD_STUDY_DATE',
      'UPLOAD_BAD_STUDY_DATE',
    ]);
    expect(parseUploadMeta({ patientName: 'Іван', studyDate: '2026-12-16' }, NOW)).toMatchObject({
      studyDate: new Date('2026-12-16T00:00:00Z'),
    });
  });
});

describe('ПІБ: псевдонім, а не текст', () => {
  it('регістр, пробіли й апострофи не змінюють хеш; інше ім’я: інший хеш', () => {
    expect(normalizePatientName('  Мар’яна   ОЛІЙНИК ')).toBe(normalizePatientName("мар'яна олійник"));
    expect(patientNameHash(SECRET, 'Іван Петренко')).toBe(patientNameHash(SECRET, 'іван  петренко'));
    expect(patientNameHash(SECRET, 'Іван Петренко')).not.toBe(patientNameHash(SECRET, 'Іван Петрук'));
    expect(patientNameHash(SECRET, 'Іван Петренко')).not.toContain('Іван');
  });
});

function memoryStore() {
  const rows: {
    id: string;
    code: string;
    idHash: string;
    sex: string | null;
    birthYear: number | null;
    displayName: string | null;
  }[] = [{ id: 'p1', code: 'П-0001', idHash: 'x', sex: null, birthYear: null, displayName: null }];
  const store: PatientStore = {
    findByCode: async (code) => rows.find((r) => r.code === code) ?? null,
    findByHash: async (h) => rows.find((r) => r.idHash === h) ?? null,
    create: async (d) => {
      const r = { id: `p${rows.length + 1}`, code: `П-000${rows.length + 1}`, ...d };
      rows.push(r);
      return r;
    },
    update: async (id, d) =>
      Object.assign(
        rows.find((r) => r.id === id)!,
        d,
      ),
  };
  return { rows, store };
}

describe('пацієнт: знайти або створити', () => {
  it('за ПІБ: перший раз створюється, вдруге той самий, введене ім’я стає відображуваним', async () => {
    const { rows, store } = memoryStore();
    const meta = parseUploadMeta({ patientName: 'Тест Пацієнт', sex: 'F', birthYear: 1961 }, NOW);
    if (isApiErrorBody(meta)) throw new Error(meta.code);
    const a = await resolvePatient(store, SECRET, meta);
    const b = await resolvePatient(store, SECRET, { ...meta, patientName: 'тест  пацієнт' });
    expect('patient' in a && a.created).toBe(true);
    expect('patient' in b && b.created).toBe(false);
    expect('patient' in a && 'patient' in b && a.patient.id === b.patient.id).toBe(true);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ sex: 'F', birthYear: 1961, displayName: 'Тест Пацієнт' });
    expect(rows[1].idHash).not.toContain('Тест');
  });

  it('за кодом: існуючий знаходиться, порожні стать і рік доповнюються; невідомий код: 404', async () => {
    const { rows, store } = memoryStore();
    const found = await resolvePatient(store, SECRET, {
      patientCode: 'П-0001',
      patientName: null,
      sex: 'M',
      birthYear: 1950,
      studyDate: null,
      note: null,
    });
    expect('patient' in found && found.patient.code).toBe('П-0001');
    expect(rows[0]).toMatchObject({ sex: 'M', birthYear: 1950 });
    const missing = await resolvePatient(store, SECRET, {
      patientCode: 'П-0999',
      patientName: null,
      sex: null,
      birthYear: null,
      studyDate: null,
      note: null,
    });
    expect('error' in missing && missing.error.code).toBe('UPLOAD_PATIENT_NOT_FOUND');
  });
});
