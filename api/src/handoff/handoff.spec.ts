import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuditService } from '../audit/audit.service';
import { AuthGuard } from '../auth/auth.guard';
import type { Session } from '../auth/session.store';
import { SessionStore } from '../auth/session.store';
import { ChangesController } from '../changes/changes.controller';
import type { Counters } from '../common/counters';
import type { AppConfig } from '../config/config';
import type { PrismaService } from '../prisma/prisma.service';
import { StudiesController } from '../studies/studies.controller';
import { UploadsController } from '../uploads/uploads.controller';
import { CaptureController, DraftsController, HandoffController } from './handoff.controller';
import { HANDOFF_TTL_MS, HandoffService, hashToken, MAX_ACTIVE_TOKENS, shortDevice } from './handoff.service';

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

function matches(row: Row, where: Where = {}): boolean {
  return Object.entries(where).every(([k, cond]) => {
    const v = row[k];
    if (k === 'data' && cond && typeof cond === 'object' && 'path' in cond) {
      const c = cond as { path: string[]; equals: unknown };
      return (v as Row)[c.path[0]] === c.equals;
    }
    if (cond instanceof Date) return v instanceof Date && v.getTime() === cond.getTime();
    if (cond && typeof cond === 'object') {
      const c = cond as { gt?: Date; lt?: Date; lte?: Date; not?: unknown };
      if (c.gt !== undefined && !(v instanceof Date && v > c.gt)) return false;
      if (c.lt !== undefined && !(v instanceof Date && v < c.lt)) return false;
      if (c.lte !== undefined && !(v instanceof Date && v <= c.lte)) return false;
      if ('not' in c && v === c.not) return false;
      return true;
    }
    return (v ?? null) === cond;
  });
}

function table(rows: Row[], key = 'id', related?: { users: Row[] }) {
  let seq = 0;
  const withUser = (r: Row | undefined) =>
    r && related ? { ...r, user: related.users.find((u) => u.id === r.userId) } : r;
  return {
    rows,
    count: async ({ where }: { where?: Where } = {}) => rows.filter((r) => matches(r, where)).length,
    create: async ({ data }: { data: Row }) => {
      const row = {
        id: `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`,
        createdAt: new Date(),
        ...data,
      };
      rows.push(row);
      return row;
    },
    upsert: async ({ where, create, update }: { where: Where; create: Row; update: Row }) => {
      const r = rows.find((x) => matches(x, where));
      if (r) Object.assign(r, update);
      else rows.push({ ...create });
      return r ?? create;
    },
    findUnique: async ({ where, include }: { where: Where; include?: unknown }) => {
      const r = rows.find((x) => matches(x, where));
      return (include ? withUser(r) : r) ?? null;
    },
    findMany: async ({ where }: { where?: Where } = {}) => rows.filter((r) => matches(r, where)),
    update: async ({ where, data }: { where: Where; data: Row }) => {
      const r = rows.find((x) => matches(x, where))!;
      Object.assign(r, data);
      return r;
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const hit = rows.filter((r) => matches(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    },
    deleteMany: async ({ where }: { where?: Where } = {}) => {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], where)) rows.splice(i, 1);
      return { count: before - rows.length };
    },
    key,
  };
}

function setup() {
  const users: Row[] = [
    { id: 'u1', login: 'lab1', roles: ['technician'], isActive: true, locale: 'uk' },
    { id: 'u2', login: 'lab2', roles: ['technician'], isActive: true, locale: 'uk' },
  ];
  const audit: Row[] = [];
  const prisma = {
    session: table([]),
    handoffToken: table([], 'id', { users }),
    auditLog: table(audit),
  };
  const counters = new Map<string, number>();
  const fakeCounters = {
    incr: async (k: string) => {
      counters.set(k, (counters.get(k) ?? 0) + 1);
      return { count: counters.get(k)!, ttlMs: 1000 };
    },
  } as unknown as Counters;
  const auditService = { record: async (e: Row) => void audit.push(e) } as unknown as AuditService;
  const config = { SESSION_IDLE_MIN: 30, SESSION_ABSOLUTE_HOURS: 12, SESSION_SWEEP_MS: 60_000 } as AppConfig;
  const sessions = new SessionStore(config, prisma as unknown as PrismaService, auditService);
  const handoff = new HandoffService(
    prisma as unknown as PrismaService,
    sessions,
    fakeCounters,
    auditService,
  );
  const desktop = async (userId = 'u1') => {
    const u = users.find((x) => x.id === userId)!;
    return (
      await sessions.create({
        id: userId,
        login: u.login as string,
        roles: ['technician'],
        mustChangePassword: false,
        ip: '10.0.0.1',
      })
    ).session;
  };
  return { prisma, sessions, handoff, desktop, audit, config, counters };
}

const UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';

async function failure(p: Promise<unknown>): Promise<{ status: number; body: unknown }> {
  try {
    await p;
  } catch (e) {
    const err = e as { getStatus(): number; getResponse(): unknown };
    return { status: err.getStatus(), body: err.getResponse() };
  }
  throw new Error('expected failure');
}

describe('телефон як камера: одноразовий код', () => {
  afterEach(() => jest.useRealTimers());

  it('код одноразовий; у БД лише sha256, без коду у відкритому вигляді', async () => {
    const t = setup();
    const me = await t.desktop();
    const { token, id } = await t.handoff.create(me, '10.0.0.1');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const stored = JSON.stringify(t.prisma.handoffToken.rows);
    expect(stored).not.toContain(token);
    expect(t.prisma.handoffToken.rows[0]).toMatchObject({ id, tokenHash: hashToken(token) });
    expect(t.prisma.handoffToken.rows[0].usedAt ?? null).toBeNull();
    expect(t.prisma.handoffToken.rows[0].expiresAt).toEqual(
      new Date((t.prisma.handoffToken.rows[0].createdAt as Date).getTime() + HANDOFF_TTL_MS),
    );

    const phone = await t.handoff.redeem(token, '10.0.0.9', UA);
    expect(phone.session).toMatchObject({
      scope: 'capture',
      login: 'lab1',
      handoffId: id,
      desktopKey: me.key,
    });
    expect(phone.token).not.toBe(token);
    expect(JSON.stringify(t.prisma.session.rows)).not.toContain(token);
    expect(await t.handoff.status(id, me)).toMatchObject({ state: 'connected', device: 'iPhone · Safari' });

    const again = await failure(t.handoff.redeem(token, '10.0.0.9', UA));
    expect(again).toEqual({ status: 400, body: { code: 'HANDOFF_INVALID', message: 'Invalid code' } });
    expect(t.audit.map((a) => a.action)).toEqual(['handoff_created', 'phone_connected']);
    expect(t.audit[1]).toMatchObject({ ip: '10.0.0.9', details: { device: 'iPhone · Safari' } });
  });

  it('прострочений, вигаданий або чужий формат: однакова відповідь 400 без подробиць', async () => {
    const t = setup();
    const me = await t.desktop();
    const { token } = await t.handoff.create(me, null);
    t.prisma.handoffToken.rows[0].expiresAt = new Date(Date.now() - 1);
    const expired = await failure(t.handoff.redeem(token, '10.0.0.9', UA));
    const unknown = await failure(t.handoff.redeem('A'.repeat(43), '10.0.0.9', UA));
    const garbage = await failure(t.handoff.redeem({ $ne: null }, '10.0.0.9', UA));
    expect(expired).toEqual(unknown);
    expect(garbage).toEqual(unknown);
    expect(unknown.status).toBe(400);
    expect(t.prisma.session.rows).toHaveLength(1);
  });

  it('після виходу з комп’ютера код не спрацьовує', async () => {
    const t = setup();
    const me = await t.desktop();
    const { token } = await t.handoff.create(me, null);
    await t.sessions.destroy(me.key);
    expect((await failure(t.handoff.redeem(token, null, UA))).status).toBe(400);
  });

  it('не більше 3 активних кодів; ліміт спроб обміну за IP', async () => {
    const t = setup();
    const me = await t.desktop();
    for (let i = 0; i < MAX_ACTIVE_TOKENS; i++) await t.handoff.create(me, null);
    expect(await failure(t.handoff.create(me, null))).toMatchObject({
      status: 429,
      body: { code: 'HANDOFF_TOO_MANY' },
    });
    for (let i = 0; i < 20; i++) await failure(t.handoff.redeem('x', '10.0.0.7', UA));
    expect((await failure(t.handoff.redeem('x', '10.0.0.7', UA))).status).toBe(429);
  });

  it('відключення з комп’ютера: сесія телефона закривається одразу; чужий телефон не відключити', async () => {
    const t = setup();
    const me = await t.desktop();
    const { token, id } = await t.handoff.create(me, null);
    const phone = await t.handoff.redeem(token, '10.0.0.9', UA);
    expect(await t.sessions.get(phone.token)).not.toBeNull();
    const other = await t.desktop('u2');
    expect((await failure(t.handoff.disconnect(id, other, null))).status).toBe(404);
    await t.handoff.disconnect(id, me, '10.0.0.1');
    expect(await t.sessions.get(phone.token)).toBeNull();
    expect(await t.handoff.status(id, me)).toMatchObject({ state: 'disconnected' });
    expect(t.audit.at(-1)).toMatchObject({ action: 'phone_disconnected', details: { handoffId: id } });
  });

  it('вихід на комп’ютері відключає підключені з нього телефони', async () => {
    const t = setup();
    const me = await t.desktop();
    const phone = await t.handoff.redeem((await t.handoff.create(me, null)).token, null, UA);
    await t.sessions.destroyLinked(me.key);
    expect(await t.sessions.get(phone.token)).toBeNull();
    expect(await t.sessions.get(undefined)).toBeNull();
  });

  it('сесія телефона: 30 хв неактивності, максимум 2 год', async () => {
    jest.useFakeTimers({ now: new Date('2026-12-18T10:00:00Z') });
    const t = setup();
    const me = await t.desktop();
    const phone = await t.handoff.redeem((await t.handoff.create(me, null)).token, null, UA);
    const s = (await t.sessions.get(phone.token))!;
    expect(s.idleExpiresAt - s.lastSeen).toBe(30 * 60_000);
    for (let i = 0; i < 4; i++) {
      jest.setSystemTime(Date.now() + 25 * 60_000);
      expect(await t.sessions.touch((await t.sessions.get(phone.token))!)).toBeTruthy();
    }
    jest.setSystemTime(Date.now() + 25 * 60_000);
    expect(await t.sessions.get(phone.token)).toBeNull();
  });

  it('коротка назва пристрою', () => {
    expect(shortDevice(UA)).toBe('iPhone · Safari');
    expect(
      shortDevice('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'),
    ).toBe('Android · Chrome');
    expect(shortDevice(undefined)).toBe('?');
  });
});

describe('сесія телефона: лише надсилання знімків', () => {
  function handler(cls: { prototype: object }, name: string): unknown {
    return (cls.prototype as Record<string, unknown>)[name];
  }

  function ctx(cls: { prototype: object }, name: string, req: Row): ExecutionContext {
    return {
      getType: () => 'http',
      getHandler: () => handler(cls, name),
      getClass: () => cls,
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
  }

  async function connected() {
    const t = setup();
    const me = await t.desktop();
    const phone = await t.handoff.redeem((await t.handoff.create(me, null)).token, null, UA);
    const guard = new AuthGuard(new Reflector(), t.sessions, {
      PUBLIC_URL: 'http://localhost:8080',
    } as AppConfig);
    const req = (cookie: string, method = 'GET', csrf?: string): Row => ({
      method,
      headers: { cookie, host: 'localhost:8080', ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    });
    return { t, me, phone, guard, req };
  }

  const denied = [
    ['список досліджень', StudiesController, 'list'],
    ['дослідження', StudiesController, 'detail'],
    ['пацієнти', UploadsController, 'patients'],
    ['мої завантаження', UploadsController, 'mine'],
    ['чернетки на комп’ютері', DraftsController, 'mine'],
    ['новий QR-код', HandoffController, 'create'],
    ['зміни', ChangesController, 'get'],
  ] as const;

  it.each(denied)('%s: 403 CAPTURE_SCOPE', async (_, cls, name) => {
    const { guard, phone, req } = await connected();
    const r = await failure(guard.canActivate(ctx(cls, name, req(`ms_capture=${phone.token}`))));
    expect(r).toMatchObject({ status: 403, body: { code: 'CAPTURE_SCOPE' } });
    const asMain = await failure(guard.canActivate(ctx(cls, name, req(`ms_session=${phone.token}`))));
    expect(asMain).toMatchObject({ status: 403, body: { code: 'CAPTURE_SCOPE' } });
  });

  it('надсилання фото і власний стан: дозволено, з CSRF; звичайна сесія сюди не пускає', async () => {
    const { guard, phone, req } = await connected();
    const r1 = req(`ms_capture=${phone.token}`, 'POST', phone.session.csrf);
    expect(await guard.canActivate(ctx(CaptureController, 'photo', r1))).toBe(true);
    expect((r1.auth as Session).scope).toBe('capture');
    expect(await guard.canActivate(ctx(CaptureController, 'me', req(`ms_capture=${phone.token}`)))).toBe(
      true,
    );
    const noCsrf = req(`ms_capture=${phone.token}`, 'POST');
    expect((await failure(guard.canActivate(ctx(CaptureController, 'photo', noCsrf)))).status).toBe(403);
    const { t } = await connected();
    const desktopToken = (
      await t.sessions.create({
        id: 'u1',
        login: 'lab1',
        roles: ['technician'],
        mustChangePassword: false,
        ip: null,
      })
    ).token;
    expect(
      (await failure(guard.canActivate(ctx(CaptureController, 'me', req(`ms_session=${desktopToken}`)))))
        .status,
    ).toBe(401);
  });

  it('після відключення: 401 і на дозволених ендпоінтах', async () => {
    const { guard, phone, me, t, req } = await connected();
    await t.handoff.disconnect(phone.session.handoffId!, me, null);
    const r = await failure(
      guard.canActivate(ctx(CaptureController, 'me', req(`ms_capture=${phone.token}`))),
    );
    expect(r).toMatchObject({ status: 401, body: { code: 'CAPTURE_UNAUTHENTICATED' } });
  });

  it('обмін коду: лише тіло запиту, код не в шляху і не в query', () => {
    const path = Reflect.getMetadata('path', handler(HandoffController, 'redeem') as object) as string;
    expect(path).toBe('redeem');
    expect((handler(HandoffController, 'redeem') as () => void).length).toBe(3);
  });
});
