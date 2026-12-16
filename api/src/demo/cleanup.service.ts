import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, type AppConfig } from '../config/config';
import { PreviousLinker } from '../dynamics/relink';
import { DraftsService } from '../handoff/drafts.service';
import { HandoffService } from '../handoff/handoff.service';
import { PrismaService } from '../prisma/prisma.service';
import { keys, OBJECT_STORAGE, type ObjectStorage } from '../storage/storage';

const DAY_MS = 86_400_000;
const BATCH = 50;

@Injectable()
export class CleanupService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Cleanup');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly linker: PreviousLinker,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
    private readonly drafts: DraftsService,
    private readonly handoff: HandoffService,
  ) {}

  onApplicationBootstrap(): void {
    const tick = () =>
      void this.run().catch((e: Error) => this.log.error(`Очищення не вдалося: ${e.message}`));
    this.timer = setInterval(tick, this.config.CLEANUP_INTERVAL_MIN * 60_000);
    this.timer.unref();
    setTimeout(tick, 30_000).unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const cutoff = new Date(now.getTime() - this.config.RETENTION_DAYS * DAY_MS);
      let removed = 0;
      for (;;) {
        const batch = await this.prisma.study.findMany({
          where: { source: 'manual', receivedAt: { lt: cutoff } },
          select: { id: true, number: true, patientId: true, receivedAt: true },
          orderBy: { receivedAt: 'asc' },
          take: BATCH,
        });
        if (!batch.length) break;
        for (const s of batch) {
          await this.remove(s);
          removed++;
        }
      }
      await this.drafts.sweep(now);
      await this.handoff.sweep(now);
      const orphans = await this.prisma.patient.deleteMany({ where: { studies: { none: {} } } });
      if (removed)
        this.log.log(`Видалено завантажень старших за ${this.config.RETENTION_DAYS} дн.: ${removed}`);
      if (orphans.count) this.log.log(`Видалено пацієнтів без досліджень: ${orphans.count}`);
      return removed;
    } finally {
      this.running = false;
    }
  }

  private async remove(s: {
    id: string;
    number: number;
    patientId: string;
    receivedAt: Date;
  }): Promise<void> {
    const prefix = keys.studyPrefix(s.id);
    const objects = await this.prisma.storedObject.findMany({
      where: { key: { startsWith: prefix } },
      select: { key: true },
    });
    await this.storage.delete(objects.map((o) => o.key));
    await this.prisma.$transaction([
      this.prisma.study.delete({ where: { id: s.id } }),
      this.prisma.storedObject.deleteMany({ where: { key: { startsWith: prefix } } }),
    ]);
    await this.linker.relink(s.patientId);
    await this.audit.record({
      action: 'study_expired',
      objectType: 'study',
      objectId: s.id,
      details: { number: s.number, receivedAt: s.receivedAt, objects: objects.length },
    });
  }
}
