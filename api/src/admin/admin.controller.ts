import { Body, Controller, Get, Inject, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import type { Request } from 'express';

import { AnalysisRunner } from '../analysis/analysis.runner';
import { CurrentSession } from '../auth/http';
import { Roles } from '../auth/roles';
import type { Session } from '../auth/session.store';
import { studyLabel } from '../common/format';
import { inputCheck, radiologistMetrics } from '../common/model-card';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { InferenceClient, type InferenceHealth } from '../inference/inference.client';
import { PrismaService } from '../prisma/prisma.service';
import { OBJECT_STORAGE, type ObjectStorage } from '../storage/storage';
import { DISPLAY_METHODS } from '../common/levels';
import { SettingsService, THRESHOLD_METHODS, TRIAGE_TARGETS } from '../settings/settings.service';

export class SettingsDto {
  @ApiPropertyOptional({ enum: THRESHOLD_METHODS })
  @IsOptional()
  @IsIn(THRESHOLD_METHODS)
  thresholdMethod?: string;

  @ApiPropertyOptional({ enum: TRIAGE_TARGETS })
  @IsOptional()
  @IsIn(TRIAGE_TARGETS)
  triageTarget?: string;

  @ApiPropertyOptional({
    enum: DISPLAY_METHODS,
    description: 'поріг показу: risk (як для сортування) або spec90',
  })
  @IsOptional()
  @IsIn(DISPLAY_METHODS)
  displayMethod?: string;
}

async function check<T>(fn: () => Promise<T>): Promise<({ ok: true } & T) | { ok: false; error: string }> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

type Card = {
  classifier?: Record<string, unknown>;
  nlp?: Record<string, unknown>;
  metrics?: Record<string, unknown> & { nih_test?: Record<string, unknown> };
  license_note?: string;
};

@ApiTags('admin')
@Roles('admin')
@Controller('admin')
export class AdminController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly inference: InferenceClient,
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
    private readonly runner: AnalysisRunner,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  private defaults(h: InferenceHealth | null): { thresholdMethod: string; triageTarget: string } {
    return {
      thresholdMethod: h?.threshold_method ?? 'f1',
      triageTarget: h?.triage_target ? h.triage_target.toFixed(2) : '0.98',
    };
  }

  @Get('model')
  @ApiOperation({
    summary: 'Картка моделі з сервісу моделі: версія, метрики, md5, режими порогів і сортування',
  })
  async model() {
    let h: InferenceHealth;
    try {
      h = await this.inference.health();
    } catch (e) {
      return { available: false, error: (e as Error).message };
    }
    const card = (h.model_card ?? {}) as Card;
    const c = card.classifier ?? {};
    const m = card.metrics ?? {};
    const nih = m.nih_test ?? {};
    return {
      available: true,
      inferenceVersion: h.version ?? null,
      device: h.device ?? null,
      classifier: {
        run: c.run ?? null,
        arch: c.arch ?? null,
        paramsM: c.params_m ?? null,
        weightsMd5: c.weights_md5 ?? null,
        promotedAt: c.promoted_at ?? null,
      },
      nlp: { decoder: card.nlp?.decoder ?? null, loaded: h.nlp_loaded ?? null },
      metrics: {
        valMacroAuroc: m.val_macro_auroc_14 ?? null,
        valImages: m.val_n_images ?? null,
        testMacroAuroc: m.test_macro_auroc_14 ?? null,
        testImages: m.test_n_images ?? null,
        nihMacroAuroc10: nih.macro_auroc_10_classes ?? null,
        nihImages: nih.n_images ?? null,
        perClassTest: m.test_per_class_auroc ?? null,
      },
      radiologist: radiologistMetrics(card, h.triage_points_test, h.triage_points_test_by_labels),
      inputCheck: inputCheck(card, h.xray_gate),
      guardVersion: h.input_guard_version ?? null,
      runtimeInSync: (h as { runtime_in_sync?: boolean }).runtime_in_sync ?? null,
      defaults: this.defaults(h),
      thresholdMethods: h.threshold_methods ?? [...THRESHOLD_METHODS],
      triagePoints: h.triage_points ?? {},
      licenseNote: card.license_note ?? null,
    };
  }

  @Get('settings')
  @ApiOperation({
    summary:
      'Налаштування аналізу: задані адміністратором, чинні, і з якими налаштуваннями оцінено дослідження',
  })
  async getSettings() {
    const h = await this.inference.health().catch(() => null);
    const s = await this.settings.get();
    const d = this.defaults(h);
    const usage = await this.prisma.analysis.groupBy({
      by: ['thresholdMethod', 'triageTarget', 'displayMethod'],
      where: { currentOf: { isNot: null } },
      _count: { _all: true },
    });
    return {
      ...s,
      effective: {
        thresholdMethod: s.thresholdMethod ?? d.thresholdMethod,
        triageTarget: s.triageTarget ?? d.triageTarget,
      },
      defaults: d,
      usage: usage
        .map((u) => ({
          thresholdMethod: u.thresholdMethod,
          triageTarget: u.triageTarget,
          displayMethod: u.displayMethod ?? 'risk',
          studies: typeof u._count === 'object' ? (u._count._all ?? 0) : 0,
        }))
        .sort((a, b) => b.studies - a.studies),
    };
  }

  @Put('settings')
  @ApiOperation({ summary: 'Змінити режим порогу і / або ціль сортування (діє на нові аналізи; у журнал)' })
  async putSettings(@CurrentSession() se: Session, @Body() dto: SettingsDto, @Req() req: Request) {
    const h = await this.inference.health().catch(() => null);
    const s = await this.settings.get();
    const d = this.defaults(h);
    await this.settings.set(
      { id: se.userId, login: se.login },
      dto,
      {
        thresholdMethod: s.thresholdMethod ?? d.thresholdMethod,
        triageTarget: s.triageTarget ?? d.triageTarget,
      },
      req.ip ?? null,
    );
    return this.getSettings();
  }

  @Get('connections')
  @ApiOperation({
    summary: 'Стан моделі (HF Space), сховища (B2) і БД; черга аналізу; останнє дослідження; ліміти демо',
  })
  async connections() {
    const [inference, storage, db, last, studies] = await Promise.all([
      check(async () => ({
        ...(await this.inference.wake()),
        version: (await this.inference.health()).version,
      })),
      check(async () => {
        await this.storage.ping();
        return { bucket: this.config.S3_BUCKET };
      }),
      check(async () => {
        await this.prisma.$queryRaw`SELECT 1`;
        return {};
      }),
      this.prisma.study.findFirst({ orderBy: { receivedAt: 'desc' } }),
      this.prisma.study.count(),
    ]);
    return {
      inference,
      storage,
      db,
      analysis: this.runner.stats,
      lastStudy: last
        ? { numberLabel: studyLabel(last.number), receivedAt: last.receivedAt, source: last.source }
        : null,
      publicUrl: this.config.PUBLIC_URL,
      demo: {
        studies,
        maxStudies: this.config.MAX_STUDIES,
        retentionDays: this.config.RETENTION_DAYS,
        uploadsPerUserHour: this.config.UPLOADS_PER_USER_HOUR,
        uploadsPerIpHour: this.config.UPLOADS_PER_IP_HOUR,
      },
    };
  }
}
