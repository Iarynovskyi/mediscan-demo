import { randomUUID } from 'node:crypto';

import type { AuditService } from '../audit/audit.service';
import type { AppConfig } from '../config/config';
import { resetDemoPasswords } from '../demo/demo-passwords';
import { SeedService } from '../demo/seed.service';
import type { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import type { Counters } from '../common/counters';
import { SessionStore } from './session.store';

type Row = Record<string, unknown> & { id: string };

function memoryDb() {
  const users: Row[] = [];
  const sessions = new Map<string, Row & { key: string; userId: string }>();
  const matchUser = (w: { id?: string; login?: string }) =>
    users.find((u) => (w.id ? u.id === w.id : u.login === w.login)) ?? null;
  const db = {
    user: {
      findUnique: async ({ where }: { where: { id?: string; login?: string } }) => matchUser(where),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const u: Row = {
          id: randomUUID(),
          mustChangePassword: false,
          isActive: true,
          failedLogins: 0,
          lockedUntil: null,
          locale: 'uk',
          ...data,
        };
        users.push(u);
        return u;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
        Object.assign(matchUser(where)!, data),
    },
    session: {
      upsert: async ({ where, create, update }: { where: { key: string }; create: Row; update: Row }) => {
        const prev = sessions.get(where.key);
        const row = prev ? Object.assign(prev, update) : { ...create };
        sessions.set(where.key, row as never);
        return row;
      },
      findUnique: async ({ where }: { where: { key: string } }) => sessions.get(where.key) ?? null,
      deleteMany: async ({ where }: { where: { key?: string; userId?: string; NOT?: unknown } & Row }) => {
        let count = 0;
        const not = (where as { key?: { not?: string } }).key?.not;
        for (const [k, s] of sessions) {
          const hit =
            typeof where.key === 'string' ? k === where.key : s.userId === where.userId && k !== not;
          if (hit) {
            sessions.delete(k);
            count++;
          }
        }
        return { count };
      },
    },
    auditLog: { create: async () => ({}) },
  };
  return { db, users, sessions };
}

const PASSWORDS = {
  DEMO_DOCTOR_PASSWORD: 'doctor-pass-2026',
  DEMO_LAB_PASSWORD: 'lab-pass-2026x',
  DEMO_ADMIN_PASSWORD: 'admin-pass-2026',
};

function config(lock: boolean): AppConfig {
  return {
    ...PASSWORDS,
    DEMO_LOCK_PASSWORDS: lock,
    SEED_ON_START: true,
    LOGIN_MAX_ATTEMPTS: 5,
    LOGIN_LOCK_MIN: 15,
    LOGIN_IP_MAX_FAILS: 50,
    LOGIN_IP_WINDOW_MIN: 15,
    LOGIN_IP_BLOCK_MIN: 15,
    SESSION_IDLE_MIN: 30,
    SESSION_ABSOLUTE_HOURS: 12,
    SESSION_WARN_SEC: 60,
    SESSION_SWEEP_MS: 60_000,
  } as unknown as AppConfig;
}

const counters = {
  incr: async () => ({ count: 1, ttlMs: 0 }),
  expireIn: async () => undefined,
  ttl: async () => 0,
  setIfAbsent: async () => true,
  del: async () => undefined,
} as unknown as Counters;
const audit = { record: async () => undefined } as unknown as AuditService;

function app(db: ReturnType<typeof memoryDb>['db'], lock = false) {
  const cfg = config(lock);
  const prisma = db as unknown as PrismaService;
  const sessions = new SessionStore(cfg, prisma, audit);
  return {
    auth: new AuthService(cfg, prisma, counters, sessions, audit),
    users: new UsersService(cfg, prisma, sessions, audit),
    sessions,
    seedUsers: () =>
      (
        new SeedService(cfg, prisma, null as never, null as never) as unknown as { users(): Promise<unknown> }
      ).users(),
  };
}

const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ status: 401 });

describe('зміна пароля переживає рестарт', () => {
  it('новий пароль працює після повторного засіву, старий ні, інші сесії закриті', async () => {
    const { db } = memoryDb();
    const first = app(db);
    await first.seedUsers();
    const a = await first.auth.login('doctor', PASSWORDS.DEMO_DOCTOR_PASSWORD, null);
    const other = await first.auth.login('doctor', PASSWORDS.DEMO_DOCTOR_PASSWORD, null);
    await first.auth.changePassword(a.session, PASSWORDS.DEMO_DOCTOR_PASSWORD, 'новий пароль лікаря', null);
    expect(await first.sessions.get(other.token)).toBeNull();
    expect(await first.sessions.get(a.token)).not.toBeNull();

    const restarted = app(db);
    expect(await restarted.seedUsers()).toEqual({ created: 0, skipped: [] });
    await expect(restarted.auth.login('doctor', 'новий пароль лікаря', null)).resolves.toHaveProperty(
      'token',
    );
    await rejects(restarted.auth.login('doctor', PASSWORDS.DEMO_DOCTOR_PASSWORD, null));
    expect(await restarted.sessions.get(a.token)).not.toBeNull();
  });

  it('засів створює лише відсутніх; паролі з env повертає тільки явний скрипт', async () => {
    const { db, users } = memoryDb();
    const s = app(db);
    expect(await s.seedUsers()).toEqual({ created: 3, skipped: [] });
    expect(await s.seedUsers()).toEqual({ created: 0, skipped: [] });
    expect(users).toHaveLength(3);
    const a = await s.auth.login('lab', PASSWORDS.DEMO_LAB_PASSWORD, null);
    await s.auth.changePassword(a.session, PASSWORDS.DEMO_LAB_PASSWORD, 'інший пароль лаборанта', null);
    const res = await resetDemoPasswords(db as never, { ...PASSWORDS });
    expect(res.map((r) => r.result)).toEqual(['reset', 'reset', 'reset']);
    expect(await s.sessions.get(a.token)).toBeNull();
    await expect(s.auth.login('lab', PASSWORDS.DEMO_LAB_PASSWORD, null)).resolves.toHaveProperty('token');
    await rejects(s.auth.login('lab', 'інший пароль лаборанта', null));
  });
});

describe('DEMO_LOCK_PASSWORDS', () => {
  it('true: лікар і лаборант не змінюють свій пароль, адміністратор змінює будь-кому', async () => {
    const { db, users } = memoryDb();
    const s = app(db, true);
    await s.seedUsers();
    const doc = await s.auth.login('doctor', PASSWORDS.DEMO_DOCTOR_PASSWORD, null);
    expect(s.auth.me(doc.session).user.passwordLocked).toBe(true);
    await expect(
      s.auth.changePassword(doc.session, PASSWORDS.DEMO_DOCTOR_PASSWORD, 'спроба змінити пароль', null),
    ).rejects.toMatchObject({ status: 403, response: { code: 'PASSWORD_CHANGE_LOCKED' } });

    const adm = await s.auth.login('admin', PASSWORDS.DEMO_ADMIN_PASSWORD, null);
    expect(s.auth.me(adm.session).user.passwordLocked).toBe(false);
    const doctor = users.find((u) => u.login === 'doctor')!;
    const by = { id: adm.session.userId, login: 'admin' };
    expect(await s.users.resetPassword(by, doctor.id, null, 'пароль від адміна')).toEqual({
      temporaryPassword: undefined,
    });
    expect(await s.sessions.get(doc.token)).toBeNull();
    const again = await s.auth.login('doctor', 'пароль від адміна', null);
    expect(again.session.mustChangePassword).toBe(false);

    const temp = await s.users.resetPassword(by, doctor.id, null);
    expect(temp.temporaryPassword).toHaveLength(16);
    expect((await s.auth.login('doctor', temp.temporaryPassword!, null)).session.mustChangePassword).toBe(
      false,
    );

    await s.auth.changePassword(adm.session, PASSWORDS.DEMO_ADMIN_PASSWORD, 'новий пароль адміна', null);
  });

  it('false: зміна пароля доступна всім', async () => {
    const { db } = memoryDb();
    const s = app(db, false);
    await s.seedUsers();
    const doc = await s.auth.login('doctor', PASSWORDS.DEMO_DOCTOR_PASSWORD, null);
    expect(s.auth.me(doc.session).user.passwordLocked).toBe(false);
    await s.auth.changePassword(doc.session, PASSWORDS.DEMO_DOCTOR_PASSWORD, 'власний пароль лікаря', null);
    await expect(s.auth.login('doctor', 'власний пароль лікаря', null)).resolves.toHaveProperty('token');
  });
});
