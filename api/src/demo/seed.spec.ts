import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DEMO_USERS } from './seed.service';
import { nihPatient, planSeed } from './seed';
import { parseTruthFile } from './nih-truth';

const root = join(__dirname, '..', '..', 'seed');
const records = [...parseTruthFile(readFileSync(join(root, 'nih_truth.jsonl'), 'utf8')).values()];

describe('набір засіву', () => {
  it('20 знімків NIH, 10 пацієнтів по два, усі файли на місці', () => {
    expect(records).toHaveLength(20);
    const patients = new Set(records.map((r) => nihPatient(r.file)));
    expect(patients.size).toBe(10);
    for (const r of records) expect(() => readFileSync(join(root, 'images', r.file))).not.toThrow();
  });

  it('UID досліджень унікальні (ідемпотентність за studyInstanceUid)', () => {
    expect(new Set(records.map((r) => r.study_instance_uid)).size).toBe(records.length);
  });

  it('лише NIH, без MIMIC', () => {
    for (const r of records) expect(r.file).toMatch(/^\d{8}_\d{3}\.png$/);
  });
});

describe('planSeed', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const plan = planSeed(records, now);

  it('пацієнт із номера NIH', () => {
    expect(nihPatient('00000075_000.png')).toBe('NIH-75');
    expect(() => nihPatient('mimic.jpg')).toThrow();
  });

  it('повторний знімок пацієнта пізніший за перший: працює динаміка', () => {
    const byPatient = new Map<string, Date[]>();
    for (const p of plan) {
      const list = byPatient.get(p.patientKey) ?? [];
      list[p.record.followup ?? 0] = p.studyDate;
      byPatient.set(p.patientKey, list);
    }
    for (const [, [first, second]] of byPatient) {
      expect(first).toBeDefined();
      expect(second).toBeDefined();
      expect(second.getTime()).toBeGreaterThan(first.getTime());
    }
  });

  it('усі дати в минулому, план детермінований', () => {
    for (const p of plan) expect(p.studyDate.getTime()).toBeLessThan(now.getTime());
    expect(planSeed(records, now)).toEqual(plan);
  });
});

describe('демо-користувачі', () => {
  it('лікар, лаборант, адміністратор з паролями з env', () => {
    expect(DEMO_USERS.map((u) => [u.login, u.roles, u.env])).toEqual([
      ['doctor', ['doctor'], 'DEMO_DOCTOR_PASSWORD'],
      ['lab', ['technician'], 'DEMO_LAB_PASSWORD'],
      ['admin', ['admin'], 'DEMO_ADMIN_PASSWORD'],
    ]);
  });
});
