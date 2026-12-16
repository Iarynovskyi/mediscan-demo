import type { AuditService } from '../audit/audit.service';
import type { Session } from '../auth/session.store';
import type { Counters } from '../common/counters';
import type { PrismaService } from '../prisma/prisma.service';
import type { ObjectStorage } from '../storage/storage';
import type { UploadsService } from '../uploads/uploads.service';
import { DRAFT_TTL_MS, DraftsService } from './drafts.service';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

function setup() {
  const rows: Record<string, unknown>[] = [];
  const stored = new Map<string, Buffer>();
  const prisma = {
    draft: {
      count: async () => rows.length,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const r = { createdAt: new Date(), ...data };
        rows.push(r);
        return r;
      },
      findUnique: async ({ where }: { where: { id: string } }) => rows.find((r) => r.id === where.id) ?? null,
      findMany: async ({ where }: { where: { createdAt: { lte?: Date } } }) =>
        rows.filter((r) => !where.createdAt.lte || (r.createdAt as Date) <= where.createdAt.lte),
      deleteMany: async ({ where }: { where: { id: string } }) => {
        const i = rows.findIndex((r) => r.id === where.id);
        if (i >= 0) rows.splice(i, 1);
        return { count: i >= 0 ? 1 : 0 };
      },
    },
  };
  const storage = {
    put: async (key: string, body: Buffer) => void stored.set(key, body),
    get: async (key: string) => stored.get(key)!,
    delete: async (keys: string[]) => keys.forEach((k) => stored.delete(k)),
    signedUrl: async (key: string) => `https://b2/${key}`,
  } as unknown as ObjectStorage;
  const upload = jest.fn(async () => ({ items: [{ index: 0, ok: true, upload: null, error: null }] }));
  const audit: Record<string, unknown>[] = [];
  const svc = new DraftsService(
    prisma as unknown as PrismaService,
    { incr: async () => ({ count: 1, ttlMs: 0 }) } as unknown as Counters,
    { record: async (e: Record<string, unknown>) => void audit.push(e) } as unknown as AuditService,
    { upload } as unknown as UploadsService,
    storage,
  );
  return { svc, rows, stored, upload, audit };
}

const phone = { userId: 'u1', login: 'lab1', scope: 'capture', handoffId: 'h1' } as Session;
const desktop = { userId: 'u1', login: 'lab1', roles: ['technician'] } as unknown as Session;

describe('чернетки з телефона', () => {
  it('фото зберігається в drafts/ без аналізу; на комп’ютері відправляється з даними пацієнта', async () => {
    const t = setup();
    const d = await t.svc.fromPhone({ buffer: PNG, size: PNG.length }, phone, '10.0.0.9');
    const key = [...t.stored.keys()][0];
    expect(key).toBe(`drafts/u1/${d.id}.png`);
    expect(t.upload).not.toHaveBeenCalled();
    expect(t.audit[0]).toMatchObject({
      action: 'phone_photo_sent',
      details: { draftId: d.id, handoffId: 'h1' },
    });
    expect((await t.svc.mine(desktop)).map((x) => x.id)).toEqual([d.id]);
    expect(await t.svc.sentBy(phone)).toBe(1);

    await t.svc.submit(d.id, { patientName: 'Іваненко Петро' }, undefined, desktop, '10.0.0.1');
    expect(t.upload).toHaveBeenCalledWith(
      [{ buffer: PNG, size: PNG.length }],
      { patientName: 'Іваненко Петро', device: 'mobile' },
      desktop,
      '10.0.0.1',
    );
    expect(t.rows).toHaveLength(0);
    expect(t.stored.size).toBe(0);
  });

  it('не JPEG / PNG: відмова; чужа чернетка: не знайдено', async () => {
    const t = setup();
    await expect(
      t.svc.fromPhone({ buffer: Buffer.from('hello'), size: 5 }, phone, null),
    ).rejects.toMatchObject({
      status: 400,
    });
    const d = await t.svc.fromPhone({ buffer: PNG, size: PNG.length }, phone, null);
    const other = { ...desktop, userId: 'u2' } as Session;
    await expect(t.svc.discard(d.id, other)).rejects.toMatchObject({ status: 404 });
  });

  it('невідправлені видаляються через 24 год', async () => {
    const t = setup();
    await t.svc.fromPhone({ buffer: PNG, size: PNG.length }, phone, null);
    expect(await t.svc.sweep(new Date(Date.now() + DRAFT_TTL_MS - 60_000))).toBe(0);
    expect(await t.svc.sweep(new Date(Date.now() + DRAFT_TTL_MS + 1000))).toBe(1);
    expect(t.stored.size).toBe(0);
  });
});
