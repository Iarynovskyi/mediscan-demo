import type { TruthRecord } from './nih-truth';

export interface SeedItem {
  record: TruthRecord;
  patientKey: string;
  studyDate: Date;
}

const DAY_MS = 86_400_000;

export function nihPatient(file: string): string {
  const m = /^(\d{8})_\d{3}\.png$/.exec(file);
  if (!m) throw new Error(`Не файл NIH: ${file}`);
  return `NIH-${Number(m[1])}`;
}

export function planSeed(records: TruthRecord[], now: Date): SeedItem[] {
  return records.map((record, i) => {
    const followup = record.followup ?? 0;
    const daysAgo = followup === 0 ? 30 : 1;
    return {
      record,
      patientKey: nihPatient(record.file),
      studyDate: new Date(now.getTime() - daysAgo * DAY_MS + i * 60_000),
    };
  });
}
