import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AboutController } from './admin/about.controller';
import { AdminController } from './admin/admin.controller';
import { AnalysisRunner } from './analysis/analysis.runner';
import { HeatmapsBackfill } from './analysis/heatmaps.backfill';
import { HeatmapsService } from './analysis/heatmaps.service';
import { LevelsBackfill } from './analysis/levels.backfill';
import { AuditService } from './audit/audit.service';
import { AuthController } from './auth/auth.controller';
import { AuthGuard } from './auth/auth.guard';
import { AuthService } from './auth/auth.service';
import { SessionStore } from './auth/session.store';
import { ChangesController } from './changes/changes.controller';
import { ChangesService } from './changes/changes.service';
import { Counters } from './common/counters';
import { TrustedProxies } from './common/trusted-proxies';
import { APP_CONFIG, type AppConfig, ConfigModule } from './config/config';
import { CleanupService } from './demo/cleanup.service';
import { DemoController } from './demo/demo.controller';
import { DemoTruthService } from './demo/demo-truth.service';
import { SeedService } from './demo/seed.service';
import { PreviousBackfill } from './dynamics/previous.backfill';
import { PreviousLinker } from './dynamics/relink';
import { HealthController } from './health/health.controller';
import { connectSpace, InferenceClient, SPACE_CONNECTOR } from './inference/inference.client';
import { PrismaModule } from './prisma/prisma.module';
import { ReportPdfService } from './report/report-pdf.service';
import { ReviewsController } from './reviews/reviews.controller';
import { ReviewsService } from './reviews/reviews.service';
import { SettingsService } from './settings/settings.service';
import { StatsController } from './stats/stats.controller';
import { StatsService } from './stats/stats.service';
import { S3Storage } from './storage/s3.storage';
import { OBJECT_STORAGE } from './storage/storage';
import { StoredObjects } from './storage/stored-objects';
import { IntakeService } from './studies/intake.service';
import { StudiesController } from './studies/studies.controller';
import { StudiesService } from './studies/studies.service';
import { UploadsModule } from './uploads/uploads.module';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';

const core = [
  {
    provide: OBJECT_STORAGE,
    inject: [APP_CONFIG],
    useFactory: (c: AppConfig) =>
      new S3Storage({
        endpoint: c.S3_ENDPOINT,
        region: c.S3_REGION,
        bucket: c.S3_BUCKET,
        accessKeyId: c.S3_ACCESS_KEY_ID,
        secretAccessKey: c.S3_SECRET_ACCESS_KEY,
        defaultTtlSec: c.SIGNED_URL_TTL_SEC,
      }),
  },
  { provide: SPACE_CONNECTOR, useValue: connectSpace },
  StoredObjects,
  InferenceClient,
  Counters,
  ChangesService,
  AuditService,
  SessionStore,
  SettingsService,
  PreviousLinker,
  HeatmapsService,
  AnalysisRunner,
  IntakeService,
];

@Global()
@Module({ providers: core, exports: core })
export class CoreModule {}

@Module({
  imports: [ConfigModule, PrismaModule, CoreModule, UploadsModule],
  controllers: [
    StudiesController,
    ReviewsController,
    ChangesController,
    HealthController,
    AuthController,
    UsersController,
    StatsController,
    AdminController,
    AboutController,
    DemoController,
  ],
  providers: [
    StudiesService,
    LevelsBackfill,
    PreviousBackfill,
    HeatmapsBackfill,
    {
      provide: TrustedProxies,
      inject: [APP_CONFIG],
      useFactory: async (c: AppConfig) => {
        const p = new TrustedProxies(c.TRUST_PROXY, c.TRUST_PROXY_HOSTS);
        await p.start();
        return p;
      },
    },
    DemoTruthService,
    SeedService,
    CleanupService,
    AuthService,
    UsersService,
    ReviewsService,
    ReportPdfService,
    StatsService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
