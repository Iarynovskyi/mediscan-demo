import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';

import { AnalysisRunner } from '../analysis/analysis.runner';
import { hashPassword, verifyPassword } from '../auth/password';
import type { Role } from '../auth/roles';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { patientIdHash } from '../patients/pseudonym';
import { PrismaService } from '../prisma/prisma.service';
import { IntakeService } from '../studies/intake.service';
import { parseTruthFile } from './nih-truth';
import { planSeed } from './seed';

export const DEMO_USERS: { login: string; roles: Role[]; env: keyof AppConfig }[] = [
  { login: 'doctor', roles: ['doctor'], env: 'DEMO_DOCTOR_PASSWORD' },
  { login: 'lab', roles: ['technician'], env: 'DEMO_LAB_PASSWORD' },
  { login: 'admin', roles: ['admin'], env: 'DEMO_ADMIN_PASSWORD' },
];

export interface SeedReport {
  users: { created: number; updated: number; skipped: string[] };
  studies: { created: number; existing: number };
  ms: number;
}

@Injectable()
export class SeedService implements OnApplicationBootstrap {
  private readonly log = new Logger('Seed');
  private running: Promise<SeedReport> | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly intake: IntakeService,
    private readonly runner: AnalysisRunner,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.SEED_ON_START) return;
    void this.run().catch((e: Error) => this.log.error(`Засів не вдався: ${e.message}`));
  }

  run(): Promise<SeedReport> {
    this.running ??= this.seed().finally(() => (this.running = null));
    return this.running;
  }

  private async seed(): Promise<SeedReport> {
    const t0 = performance.now();
    const users = await this.users();
    const studies = await this.studies();
    const report = { users, studies, ms: Math.round(performance.now() - t0) };
    if (users.created || users.updated || studies.created) {
      this.log.log(
        `Засів: користувачі +${users.created} (оновлено ${users.updated}), знімки +${studies.created} ` +
          `(уже були ${studies.existing}), ${report.ms} мс`,
      );
    }
    if (users.skipped.length) this.log.warn(`Без пароля в env, не створено: ${users.skipped.join(', ')}`);
    return report;
  }

  private async users(): Promise<SeedReport['users']> {
    const out = { created: 0, updated: 0, skipped: [] as string[] };
    for (const u of DEMO_USERS) {
      const password = this.config[u.env] as string | undefined;
      if (!password) {
        out.skipped.push(u.login);
        continue;
      }
      const existing = await this.prisma.user.findUnique({ where: { login: u.login } });
      if (!existing) {
        const created = await this.prisma.user.create({
          data: { login: u.login, roles: u.roles, passwordHash: await hashPassword(password) },
        });
        await this.prisma.auditLog.create({
          data: {
            action: 'user_created',
            objectType: 'user',
            objectId: created.id,
            details: { login: u.login, roles: u.roles, via: 'seed' },
          },
        });
        out.created++;
      } else if (!(await verifyPassword(existing.passwordHash, password))) {
        await this.prisma.user.update({
          where: { id: existing.id },
          data: { passwordHash: await hashPassword(password), passwordChangedAt: new Date() },
        });
        await this.prisma.session.deleteMany({ where: { userId: existing.id } });
        out.updated++;
      }
    }
    return out;
  }

  private async studies(): Promise<SeedReport['studies']> {
    const dir = resolve(this.config.SEED_DIR);
    const records = [...parseTruthFile(await readFile(join(dir, 'nih_truth.jsonl'), 'utf8')).values()];
    const existing = new Set(
      (
        await this.prisma.study.findMany({
          where: { studyInstanceUid: { in: records.map((r) => r.study_instance_uid) } },
          select: { studyInstanceUid: true },
        })
      ).map((s) => s.studyInstanceUid),
    );
    let created = 0;
    for (const item of planSeed(records, new Date())) {
      const r = item.record;
      if (existing.has(r.study_instance_uid)) continue;
      const idHash = patientIdHash(this.config.PATIENT_ID_SECRET, item.patientKey, r.study_instance_uid);
      const patient = await this.prisma.patient.upsert({ where: { idHash }, create: { idHash }, update: {} });
      await this.intake.create({
        image: await readFile(join(dir, 'images', r.file)),
        kind: 'png',
        patientId: patient.id,
        source: 'seed',
        viewPosition: r.view ?? null,
        studyInstanceUid: r.study_instance_uid,
        studyDate: item.studyDate,
        receivedAt: item.studyDate,
      });
      created++;
    }
    return { created, existing: existing.size };
  }

  async waitForAnalysis(): Promise<void> {
    await this.runner.idle();
  }
}
