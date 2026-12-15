import type { Prediction } from '../common/types';
import type { AppConfig } from '../config/config';
import { InferenceError, type InferenceClient } from '../inference/inference.client';
import type { PrismaService } from '../prisma/prisma.service';
import type { ObjectStorage } from '../storage/storage';
import type { StoredObjects } from '../storage/stored-objects';
import type { AnalysisRunner } from './analysis.runner';
import { HeatmapsBackfill } from './heatmaps.backfill';
import { HeatmapsService } from './heatmaps.service';

const p = (id: number, name_en: string, probability: number): Prediction => ({
  id,
  name_en,
  name_uk: name_en,
  probability,
  threshold: 0.3,
  is_detected: probability >= 0.3,
  level: probability >= 0.5 ? 'likely' : probability >= 0.3 ? 'possible' : 'unlikely',
});
const OPACITY_PNEUMONIA = [p(0, 'Lung Opacity', 0.73), p(1, 'Pneumonia', 0.36), p(2, 'Edema', 0.05)];

function service() {
  const stored = new Map<string, { classId: number; key: string }>();
  const calls: number[] = [];
  const prisma = {
    study: {
      findUnique: async () => ({
        id: 's1',
        number: 7,
        image: { key: 'img', contentType: 'image/png' },
        analysis: { id: 'a1', thresholdMethod: 'f1' },
      }),
    },
    heatmap: {
      findUnique: async ({ where }: { where: { analysisId_classId: { classId: number } } }) => {
        const hit = stored.get(String(where.analysisId_classId.classId));
        return hit ? { object: { key: hit.key } } : null;
      },
      upsert: async ({ create }: { create: { classId: number; objectId: string } }) => {
        stored.set(String(create.classId), { classId: create.classId, key: create.objectId });
      },
      findMany: async () => [...stored.values()].map((s) => ({ classId: s.classId })),
    },
  };
  const inference = {
    analyze: async (_i: Buffer, _t: string, o: { heatmapClass: number }) => {
      calls.push(o.heatmapClass);
      return { heatmap: { mask_png_base64: 'AAAA', device: 'cpu' } };
    },
  };
  const objects = { put: async (key: string) => ({ id: key }) };
  const storage = { get: async () => Buffer.from('x') };
  const s = new HeatmapsService(
    prisma as unknown as PrismaService,
    inference as unknown as InferenceClient,
    objects as unknown as StoredObjects,
    storage as unknown as ObjectStorage,
  );
  return { s, calls, stored };
}

describe('теплова карта за замовчуванням під час аналізу', () => {
  it('карта з відповіді моделі вже для виділеного стану: окремого запиту до Space немає', async () => {
    const { s, calls } = service();
    expect(await s.ensureDefault('s1', 'a1', OPACITY_PNEUMONIA, { classId: 0, mask: 'AAAA' })).toBe(0);
    expect(calls).toEqual([]);
    expect(await s.classesFor('a1')).toEqual([0]);
  });

  it('модель повернула карту іншого стану: одразу рахується карта першого видимого стану', async () => {
    const { s, calls } = service();
    expect(await s.ensureDefault('s1', 'a1', OPACITY_PNEUMONIA, { classId: 1, mask: 'AAAA' })).toBe(0);
    expect(calls).toEqual([0]);
    expect(await s.classesFor('a1')).toEqual([0, 1]);
  });

  it('карти за кліком кешуються: повторний і одночасний запит Space не кличуть', async () => {
    const { s, calls } = service();
    const [a, b] = await Promise.all([s.keyFor('s1', 2), s.keyFor('s1', 2)]);
    expect(b).toBe(a);
    expect(await s.keyFor('s1', 2)).toBe(a);
    expect(calls).toEqual([2]);
  });
});

function backfill(
  rows: { id: string; heatmaps: number[]; unreliable?: boolean }[],
  keyFor: jest.Mock<Promise<string>, [string, number]>,
) {
  const prisma = {
    study: {
      findMany: async () =>
        rows.map((r, i) => ({
          id: r.id,
          number: i + 1,
          analysis: {
            predictions: OPACITY_PNEUMONIA,
            unreliable: r.unreliable ?? false,
            heatmaps: r.heatmaps.map((classId) => ({ classId })),
          },
        })),
    },
  };
  const b = new HeatmapsBackfill(
    { HEATMAP_BACKFILL: true, HEATMAP_BACKFILL_PAUSE_SEC: 30 } as AppConfig,
    prisma as unknown as PrismaService,
    { keyFor } as unknown as HeatmapsService,
    { idle: async () => undefined } as unknown as AnalysisRunner,
  );
  const sleeps: number[] = [];
  b.sleep = async (ms: number) => {
    sleeps.push(ms);
  };
  return { b, sleeps };
}

describe('дорахунок карт для засіяних досліджень', () => {
  it('по одному, з паузою, лише без карти виділеного стану', async () => {
    const rows = [
      { id: 's1', heatmaps: [0] },
      { id: 's2', heatmaps: [1] },
      { id: 's3', heatmaps: [] as number[], unreliable: true },
      { id: 's4', heatmaps: [] as number[] },
    ];
    const keyFor = jest.fn<Promise<string>, [string, number]>(async (id, cls) => {
      rows.find((r) => r.id === id)!.heatmaps.push(cls);
      return 'k';
    });
    const { b, sleeps } = backfill(rows, keyFor);
    expect(await b.run()).toBe(2);
    expect(keyFor.mock.calls).toEqual([
      ['s2', 0],
      ['s4', 0],
    ]);
    expect(sleeps).toEqual([30_000, 30_000, 30_000]);
  });

  it('Space недоступний або квота: довша пауза, після 3 помилок поспіль зупинка', async () => {
    const keyFor = jest.fn<Promise<string>, [string, number]>(async () => {
      throw new InferenceError('quota exceeded');
    });
    const { b, sleeps } = backfill([{ id: 's1', heatmaps: [] }], keyFor);
    expect(await b.run()).toBe(0);
    expect(keyFor).toHaveBeenCalledTimes(3);
    expect(sleeps).toEqual([30_000, 300_000, 300_000]);
  });

  it('знімок, який Space відхилив, пропускається без повторів', async () => {
    const keyFor = jest.fn<Promise<string>, [string, number]>(async () => {
      throw new InferenceError('bad image', true);
    });
    const { b } = backfill([{ id: 's1', heatmaps: [] }], keyFor);
    expect(await b.run()).toBe(0);
    expect(keyFor).toHaveBeenCalledTimes(1);
  });
});
