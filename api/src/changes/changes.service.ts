import { Inject, Injectable, Logger } from '@nestjs/common';

import { criticalLikely, riskPolicy } from '../analysis/risk';
import type { Prediction } from '../common/types';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { PrismaService } from '../prisma/prisma.service';

export interface StudyChange {
  studyId: string;
  number: number;
  status: string;
  risk: string | null;
  critical: string[] | null;
}

export interface ChangesDto {
  now: string;
  changes: StudyChange[];
  removed: boolean;
  drafts: boolean;
}

const MAX_WINDOW_MS = 10 * 60_000;
const OVERLAP_MS = 2000;

@Injectable()
export class ChangesService {
  private readonly log = new Logger('Changes');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
  ) {}

  touch(studyId: string): void {
    this.prisma.study
      .updateMany({ where: { id: studyId }, data: { updatedAt: new Date() } })
      .catch((e: Error) => this.log.warn(`touch ${studyId}: ${e.message}`));
  }

  async since(raw: string | undefined, doctor = true, userId?: string): Promise<ChangesDto> {
    const now = new Date();
    const parsed = raw ? new Date(raw) : null;
    const from =
      parsed && !Number.isNaN(parsed.getTime()) && now.getTime() - parsed.getTime() <= MAX_WINDOW_MS
        ? parsed
        : new Date(now.getTime() - 3000);
    const rows = await this.prisma.study.findMany({
      where: { updatedAt: { gt: from } },
      orderBy: { updatedAt: 'asc' },
      take: 200,
      select: {
        id: true,
        number: true,
        status: true,
        risk: true,
        analysis: { select: { predictions: true, createdAt: true } },
      },
    });
    const removed = await this.prisma.auditLog.count({
      where: { action: 'study_expired', at: { gt: from } },
    });
    const drafts = userId ? await this.prisma.draft.count({ where: { userId, createdAt: { gt: from } } }) : 0;
    const policy = riskPolicy(this.config);
    return {
      now: new Date(now.getTime() - OVERLAP_MS).toISOString(),
      removed: removed > 0,
      drafts: drafts > 0,
      changes: rows.map((s) => {
        const fresh = s.analysis && s.analysis.createdAt > from;
        const critical =
          doctor && fresh && s.risk === 'high' && s.status === 'done'
            ? criticalLikely(s.analysis!.predictions as unknown as Prediction[], policy)
            : [];
        return {
          studyId: s.id,
          number: s.number,
          status: s.status,
          risk: doctor ? s.risk : null,
          critical: critical.length ? critical : null,
        };
      }),
    };
  }
}
