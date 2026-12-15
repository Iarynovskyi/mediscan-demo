import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { AnalysisRunner } from '../analysis/analysis.runner';
import { Public } from '../auth/roles';
import { InferenceClient } from '../inference/inference.client';
import { PrismaService } from '../prisma/prisma.service';
import { OBJECT_STORAGE, type ObjectStorage } from '../storage/storage';

interface Check {
  ok: boolean;
  ms: number;
  error?: string;
  [k: string]: unknown;
}

async function check(fn: () => Promise<Record<string, unknown> | void>): Promise<Check> {
  const t0 = performance.now();
  try {
    const extra = (await fn()) ?? {};
    return { ok: true, ms: Math.round(performance.now() - t0), ...extra };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), error: (e as Error).message };
  }
}

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inference: InferenceClient,
    private readonly runner: AnalysisRunner,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Процес живий (без звернень до БД, B2 і моделі): для health check Render' })
  health(): { status: string; uptimeSec: number } {
    return { status: 'ok', uptimeSec: Math.round(process.uptime()) };
  }

  @Public()
  @Get('deep')
  @ApiOperation({ summary: 'Будить HF Space і перевіряє БД і B2. 503, якщо щось недоступне' })
  async deep(@Res({ passthrough: true }) res: Response): Promise<Record<string, unknown>> {
    const [db, storage, model] = await Promise.all([
      check(async () => {
        await this.prisma.$queryRaw`SELECT 1`;
      }),
      check(() => this.storage.ping()),
      check(async () => ({ ...(await this.inference.wake()) })),
    ]);
    const ok = db.ok && storage.ok && model.ok;
    res.status(ok ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE);
    const mem = process.memoryUsage();
    return {
      status: ok ? 'ok' : 'degraded',
      db,
      storage,
      model,
      analysis: this.runner.stats,
      memoryMb: { rss: Math.round(mem.rss / 2 ** 20), heapUsed: Math.round(mem.heapUsed / 2 ** 20) },
    };
  }
}
