import { Inject, Injectable, Logger } from '@nestjs/common';

import type { Prediction } from '../common/types';
import { PrismaService } from '../prisma/prisma.service';
import { InferenceClient, InferenceError } from '../inference/inference.client';
import { keys, OBJECT_STORAGE, type ObjectStorage } from '../storage/storage';
import { StoredObjects } from '../storage/stored-objects';
import { mainFindingClass } from './main-finding';

@Injectable()
export class HeatmapsService {
  private readonly log = new Logger('Heatmaps');
  private readonly pending = new Map<string, Promise<string>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly inference: InferenceClient,
    private readonly objects: StoredObjects,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage,
  ) {}

  async save(studyId: string, analysisId: string, classId: number, maskBase64: string): Promise<string> {
    const key = keys.heatmap(studyId, analysisId, classId);
    const obj = await this.objects.put(key, Buffer.from(maskBase64, 'base64'), 'image/png');
    await this.prisma.heatmap.upsert({
      where: { analysisId_classId: { analysisId, classId } },
      create: { analysisId, classId, objectId: obj.id },
      update: { objectId: obj.id },
    });
    return key;
  }

  async ensureDefault(
    studyId: string,
    analysisId: string,
    predictions: readonly Prediction[],
    given?: { classId: number; mask: string } | null,
  ): Promise<number | null> {
    if (given) await this.save(studyId, analysisId, given.classId, given.mask);
    const main = mainFindingClass(predictions);
    if (main !== null && main !== given?.classId) await this.keyFor(studyId, main);
    return main;
  }

  async classesFor(analysisId: string): Promise<number[]> {
    const rows = await this.prisma.heatmap.findMany({ where: { analysisId }, select: { classId: true } });
    return rows.map((r) => r.classId).sort((a, b) => a - b);
  }

  async keyFor(studyId: string, classId: number): Promise<string | null> {
    const study = await this.prisma.study.findUnique({
      where: { id: studyId },
      include: { analysis: true, image: true },
    });
    const a = study?.analysis;
    if (!study || !a) return null;
    const hit = await this.prisma.heatmap.findUnique({
      where: { analysisId_classId: { analysisId: a.id, classId } },
      include: { object: true },
    });
    if (hit) return hit.object.key;
    const id = `${a.id}:${classId}`;
    const running = this.pending.get(id);
    if (running) return running;
    const p = (async () => {
      const image = await this.storage.get(study.image.key);
      const res = await this.inference.analyze(image, study.image.contentType, {
        threshold_method: a.thresholdMethod,
        heatmapClass: classId,
        withHeatmap: true,
      });
      const mask = res.heatmap?.mask_png_base64;
      if (!mask) throw new InferenceError('HF Space did not return a heatmap mask (update the Space)');
      this.log.log(`№${study.number}: теплова карта класу ${classId} (${res.heatmap?.device ?? '?'})`);
      return this.save(study.id, a.id, classId, mask);
    })().finally(() => this.pending.delete(id));
    this.pending.set(id, p);
    return p;
  }
}
