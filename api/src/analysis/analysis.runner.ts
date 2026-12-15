import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { ChangesService } from '../changes/changes.service';
import { studyLabel } from '../common/format';
import { withDisplayThresholds, withLevels } from '../common/levels';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { PreviousLinker } from '../dynamics/relink';
import { Prisma } from '../generated/prisma/client';
import { InferenceClient, InferenceError } from '../inference/inference.client';
import { PrismaService } from '../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';
import { OBJECT_STORAGE, type ObjectStorage } from '../storage/storage';
import { analysisError, formatAnalysisError } from './analysis-error';
import { HeatmapsService } from './heatmaps.service';
import { mainFindingClass } from './main-finding';
import { riskOf, riskPolicy, sortRank } from './risk';

class Rejected extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

@Injectable()
export class AnalysisRunner implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Analysis');
  private readonly queue: string[] = [];
  private readonly queued = new Set<string>();
  private running = 0;
  private stopped = false;
  private idleWaiters: (() => void)[] = [];

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly inference: InferenceClient,
    private readonly settings: SettingsService,
    private readonly heatmaps: HeatmapsService,
    private readonly linker: PreviousLinker,
    private readonly changes: ChangesService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const pending = await this.prisma.study.findMany({
      where: { status: { in: ['received', 'analyzing'] } },
      orderBy: { receivedAt: 'asc' },
      select: { id: true, attempts: true },
    });
    if (pending.length) this.log.log(`Після старту на аналіз: ${pending.length}`);
    for (const s of pending) {
      if (s.attempts >= this.config.ANALYSIS_ATTEMPTS * 2) {
        await this.fail(s.id, new Error('аналіз переривався перезапуском сервісу'));
      } else {
        this.enqueue(s.id);
      }
    }
  }

  onApplicationShutdown(): void {
    this.stopped = true;
  }

  get stats(): { queued: number; running: number } {
    return { queued: this.queue.length, running: this.running };
  }

  enqueue(studyId: string): void {
    if (this.stopped || this.queued.has(studyId)) return;
    this.queued.add(studyId);
    this.queue.push(studyId);
    this.pump();
  }

  idle(): Promise<void> {
    if (!this.running && !this.queue.length) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private pump(): void {
    while (!this.stopped && this.running < this.config.ANALYSIS_CONCURRENCY && this.queue.length) {
      const id = this.queue.shift()!;
      this.running++;
      void this.run(id).finally(() => {
        this.running--;
        this.queued.delete(id);
        this.pump();
        if (!this.running && !this.queue.length) this.idleWaiters.splice(0).forEach((r) => r());
      });
    }
  }

  private async run(studyId: string): Promise<void> {
    const max = this.config.ANALYSIS_ATTEMPTS;
    for (let attempt = 1; ; attempt++) {
      try {
        await this.process(studyId);
        return;
      } catch (e) {
        const err = e as Error;
        const final = err instanceof Rejected || attempt >= max || this.stopped;
        if (!final) {
          this.log.warn(`${studyId}: спроба ${attempt} невдала (${err.message}), повтор`);
          await sleep(this.config.ANALYSIS_BACKOFF_MS * 2 ** (attempt - 1));
          continue;
        }
        await this.fail(studyId, err).catch((x: Error) => this.log.error(`${studyId}: ${x.message}`));
        return;
      }
    }
  }

  private async process(studyId: string): Promise<void> {
    const study = await this.prisma.study.findUnique({ where: { id: studyId }, include: { image: true } });
    if (!study || ['done', 'unreliable', 'reviewed'].includes(study.status)) return;
    await this.prisma.study.update({
      where: { id: study.id },
      data: { status: 'analyzing', error: null, attempts: { increment: 1 } },
    });
    this.changes.touch(study.id);
    const t0 = performance.now();
    const image = await this.storage.get(study.image.key);
    let res;
    try {
      res = await this.inference.analyze(image, study.image.contentType, {
        ...(await this.settings.analysisOptions()),
        view: study.viewPosition ?? 'auto',
        withHeatmap: true,
      });
    } catch (e) {
      if (e instanceof InferenceError && e.client) {
        throw new Rejected(formatAnalysisError('ANALYSIS_REJECTED', e.message));
      }
      throw e;
    }
    const processingMs = Math.round(performance.now() - t0);
    const info = await this.inference.modelInfo();
    const displayMethod = await this.settings.displayMethod();
    const policy = riskPolicy(this.config);
    const predictions = withLevels(
      withDisplayThresholds(res.predictions, displayMethod, info.thresholds, policy.critical),
    );
    const risk = riskOf(res.triage, predictions, policy);
    const status = res.unreliable ? 'unreliable' : 'done';
    const json = (v: unknown) => v as Prisma.InputJsonValue;
    const now = new Date();
    const analysis = await this.prisma.$transaction(async (tx) => {
      await tx.analysis.updateMany({
        where: { studyId: study.id, supersededAt: null },
        data: { supersededAt: now },
      });
      const a = await tx.analysis.create({
        data: {
          studyId: study.id,
          viewPosition: study.viewPosition,
          modelVersion: info.modelVersion,
          thresholdMethod: res.threshold_method ?? info.thresholdMethod,
          displayMethod,
          predictions: json(predictions),
          triageScore: res.triage?.score ?? null,
          triageThreshold: res.triage?.threshold ?? null,
          triageDecision: res.triage?.decision ?? null,
          triageTarget: res.triage?.target_sensitivity ?? null,
          inputWarnings: json(res.input_warnings),
          unreliable: res.unreliable,
          oodScore: res.ood_score,
          reportText: res.global_report,
          removedSentences: json(res.removed_sentences),
          imageWidth: study.imageWidth,
          imageHeight: study.imageHeight,
          processingMs,
        },
      });
      await tx.study.update({
        where: { id: study.id },
        data: {
          analysisId: a.id,
          status,
          risk,
          unreliable: res.unreliable,
          sortRank: sortRank(status, risk),
          error: null,
          attempts: 0,
        },
      });
      return a;
    });
    const hm = res.heatmap;
    if (hm?.mask_png_base64) {
      await this.heatmaps
        .save(study.id, analysis.id, hm.class_id, hm.mask_png_base64)
        .catch((e: Error) =>
          this.log.warn(`${studyLabel(study.number)}: теплова карта не збережена (${e.message})`),
        );
    }
    this.log.log(`${studyLabel(study.number)}: ${status}, ризик ${risk}, ${processingMs} мс`);
    await this.linker.relink(study.patientId);
    this.changes.touch(study.id);
    const main = mainFindingClass(predictions);
    if (hm?.mask_png_base64 && main !== null && main !== hm.class_id) {
      void this.heatmaps
        .keyFor(study.id, main)
        .catch((e: Error) =>
          this.log.warn(`${studyLabel(study.number)}: теплова карта ${main}: ${e.message}`),
        );
    }
  }

  private async fail(studyId: string, err: Error): Promise<void> {
    const study = await this.prisma.study.findUnique({ where: { id: studyId }, include: { analysis: true } });
    if (!study) return;
    const error =
      err instanceof Rejected
        ? err.message
        : formatAnalysisError('ANALYSIS_FAILED', analysisError(err.message)?.detail ?? err.message);
    if (study.analysis) {
      const status = study.analysis.unreliable ? 'unreliable' : 'done';
      await this.prisma.study.update({
        where: { id: study.id },
        data: {
          status,
          sortRank: sortRank(status, study.risk),
          error: formatAnalysisError('REANALYSIS_FAILED', analysisError(error)?.detail ?? error),
        },
      });
    } else {
      await this.prisma.study.update({
        where: { id: study.id },
        data: { status: 'failed', risk: null, sortRank: sortRank('failed', null), error },
      });
      await this.linker.relink(study.patientId);
    }
    this.log.error(`${studyLabel(study.number)}: помилка аналізу: ${error}`);
    this.changes.touch(study.id);
  }
}
