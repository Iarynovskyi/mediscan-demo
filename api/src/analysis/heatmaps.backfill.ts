import { setTimeout as delay } from 'node:timers/promises';

import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';

import type { Prediction } from '../common/types';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { InferenceError } from '../inference/inference.client';
import { PrismaService } from '../prisma/prisma.service';
import { AnalysisRunner } from './analysis.runner';
import { HeatmapsService } from './heatmaps.service';
import { mainFindingClass } from './main-finding';

const MAX_FAILURES = 3;
const BACKOFF = 10;

@Injectable()
export class HeatmapsBackfill implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('HeatmapsBackfill');
  private readonly abort = new AbortController();
  private readonly skipped = new Set<string>();
  sleep = (ms: number) => delay(ms, undefined, { signal: this.abort.signal });

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly heatmaps: HeatmapsService,
    private readonly runner: AnalysisRunner,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.HEATMAP_BACKFILL) return;
    void this.run().catch((e: Error) => {
      if (e.name !== 'AbortError') this.log.warn(`Дорахунок теплових карт зупинено: ${e.message}`);
    });
  }

  onModuleDestroy(): void {
    this.abort.abort();
  }

  async next(): Promise<{ studyId: string; number: number; classId: number } | null> {
    const rows = await this.prisma.study.findMany({
      where: { analysisId: { not: null }, status: { in: ['done', 'reviewed'] } },
      orderBy: { receivedAt: 'desc' },
      select: {
        id: true,
        number: true,
        analysis: {
          select: { predictions: true, unreliable: true, heatmaps: { select: { classId: true } } },
        },
      },
    });
    for (const s of rows) {
      const a = s.analysis;
      if (!a || a.unreliable) continue;
      const classId = mainFindingClass(a.predictions as unknown as Prediction[]);
      if (classId === null || this.skipped.has(`${s.id}:${classId}`)) continue;
      if (a.heatmaps.some((h) => h.classId === classId)) continue;
      return { studyId: s.id, number: s.number, classId };
    }
    return null;
  }

  async run(): Promise<number> {
    const pause = this.config.HEATMAP_BACKFILL_PAUSE_SEC * 1000;
    let built = 0;
    let failures = 0;
    await this.sleep(pause);
    for (;;) {
      await this.runner.idle();
      const job = await this.next();
      if (!job) break;
      try {
        await this.heatmaps.keyFor(job.studyId, job.classId);
        built++;
        failures = 0;
        await this.sleep(pause);
      } catch (e) {
        if (e instanceof InferenceError && e.client) {
          this.skipped.add(`${job.studyId}:${job.classId}`);
          continue;
        }
        failures++;
        this.log.warn(`№${job.number}: теплова карта ${job.classId} не побудована (${(e as Error).message})`);
        if (failures >= MAX_FAILURES) {
          this.log.warn(`Дорахунок теплових карт призупинено після ${failures} помилок поспіль`);
          break;
        }
        await this.sleep(pause * BACKOFF);
      }
    }
    if (built) this.log.log(`Дораховано теплових карт за замовчуванням: ${built}`);
    return built;
  }
}
