import { randomUUID } from 'node:crypto';

import { Injectable, Logger } from '@nestjs/common';

import { AnalysisRunner } from '../analysis/analysis.runner';
import { ChangesService } from '../changes/changes.service';
import { newUid } from '../common/ids';
import { CONTENT_TYPE, EXTENSION, imageSize, type ImageKind } from '../common/image';
import { studyLabel } from '../common/format';
import { PreviousLinker } from '../dynamics/relink';
import type { Study } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { keys } from '../storage/storage';
import { StoredObjects } from '../storage/stored-objects';

export interface NewStudy {
  image: Buffer;
  kind: ImageKind;
  patientId: string;
  source: 'seed' | 'manual';
  viewPosition?: string | null;
  studyInstanceUid?: string;
  studyDate?: Date | null;
  note?: string | null;
  receivedAt?: Date;
}

@Injectable()
export class IntakeService {
  private readonly log = new Logger('Intake');

  constructor(
    private readonly prisma: PrismaService,
    private readonly objects: StoredObjects,
    private readonly linker: PreviousLinker,
    private readonly runner: AnalysisRunner,
    private readonly changes: ChangesService,
  ) {}

  async create(n: NewStudy): Promise<Study> {
    const size = imageSize(n.image);
    if (!size) throw new Error('Не вдалося прочитати розмір зображення');
    const id = randomUUID();
    const object = await this.objects.put(keys.image(id, EXTENSION[n.kind]), n.image, CONTENT_TYPE[n.kind]);
    const study = await this.prisma.study.create({
      data: {
        id,
        patientId: n.patientId,
        studyInstanceUid: n.studyInstanceUid ?? newUid(),
        studyDate: n.studyDate ?? null,
        note: n.note ?? null,
        ...(n.receivedAt ? { receivedAt: n.receivedAt } : {}),
        source: n.source,
        viewPosition: n.viewPosition ?? null,
        imageId: object.id,
        imageWidth: size.width,
        imageHeight: size.height,
      },
    });
    await this.linker.relink(n.patientId);
    this.log.log(`Прийнято ${studyLabel(study.number)} (${n.source}, ${size.width}×${size.height})`);
    this.changes.touch(study.id);
    this.runner.enqueue(study.id);
    return study;
  }
}
