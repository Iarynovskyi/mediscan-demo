import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { APP_CONFIG, type AppConfig } from '../config/config';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { Role } from './roles';
import { DEFAULT_LANG, type Lang } from '../i18n/messages';

export interface SessionData {
  userId: string;
  login: string;
  roles: Role[];
  csrf: string;
  mustChangePassword: boolean;
  locale?: Lang;
  createdAt: number;
  lastSeen: number;
  ip: string | null;
  scope?: 'capture';
  handoffId?: string;
  desktopKey?: string;
}

export const CAPTURE_IDLE_MS = 30 * 60_000;
export const CAPTURE_ABSOLUTE_MS = 2 * 3_600_000;

export interface Session extends SessionData {
  key: string;
  idleExpiresAt: number;
  absoluteExpiresAt: number;
}

export type ExpiryReason = 'idle' | 'absolute';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

@Injectable()
export class SessionStore implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger('Sessions');
  private readonly idleMs: number;
  private readonly absoluteMs: number;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {
    this.idleMs = config.SESSION_IDLE_MIN * 60_000;
    this.absoluteMs = config.SESSION_ABSOLUTE_HOURS * 3_600_000;
  }

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sweep(), this.config.SESSION_SWEEP_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  get idleTimeoutMs(): number {
    return this.idleMs;
  }

  private limits(d: SessionData): { idle: number; absolute: number } {
    return d.scope === 'capture'
      ? { idle: CAPTURE_IDLE_MS, absolute: CAPTURE_ABSOLUTE_MS }
      : { idle: this.idleMs, absolute: this.absoluteMs };
  }

  private view(key: string, d: SessionData): Session {
    const { idle, absolute } = this.limits(d);
    return { ...d, key, idleExpiresAt: d.lastSeen + idle, absoluteExpiresAt: d.createdAt + absolute };
  }

  private deadline(d: SessionData): number {
    const { idle, absolute } = this.limits(d);
    return Math.min(d.lastSeen + idle, d.createdAt + absolute);
  }

  private async write(key: string, d: SessionData): Promise<void> {
    const row = {
      userId: d.userId,
      data: d as unknown as Prisma.InputJsonValue,
      deadline: new Date(this.deadline(d)),
      expiresAt: new Date(d.createdAt + this.limits(d).absolute),
    };
    await this.prisma.session.upsert({ where: { key }, create: { key, ...row }, update: row });
  }

  async create(
    user: {
      id: string;
      login: string;
      roles: Role[];
      mustChangePassword: boolean;
      locale?: Lang;
      ip: string | null;
    },
    capture?: { handoffId: string; desktopKey: string },
  ): Promise<{ token: string; session: Session }> {
    const token = randomBytes(32).toString('base64url');
    const key = sha256(token);
    const now = Date.now();
    const d: SessionData = {
      userId: user.id,
      login: user.login,
      roles: user.roles,
      csrf: randomBytes(24).toString('base64url'),
      mustChangePassword: user.mustChangePassword,
      locale: user.locale ?? DEFAULT_LANG,
      createdAt: now,
      lastSeen: now,
      ip: user.ip,
      ...(capture ? { scope: 'capture' as const, ...capture } : {}),
    };
    await this.write(key, d);
    return { token, session: this.view(key, d) };
  }

  async get(token: string | undefined): Promise<Session | null> {
    if (!token || token.length > 128) return null;
    const key = sha256(token);
    const row = await this.prisma.session.findUnique({ where: { key } });
    if (!row) return null;
    const d = row.data as unknown as SessionData;
    const now = Date.now();
    if (now >= this.deadline(d)) {
      await this.expire(key, d);
      return null;
    }
    return this.view(key, d);
  }

  async alive(key: string): Promise<boolean> {
    const row = await this.prisma.session.findUnique({ where: { key }, select: { deadline: true } });
    return row !== null && row.deadline.getTime() > Date.now();
  }

  async touch(s: Session, minIntervalMs = 0): Promise<Session> {
    const now = Date.now();
    if (now - s.lastSeen < minIntervalMs) return s;
    const d: SessionData = { ...this.data(s), lastSeen: now };
    await this.write(s.key, d);
    return this.view(s.key, d);
  }

  async update(
    s: Session,
    patch: Partial<Pick<SessionData, 'mustChangePassword' | 'locale'>>,
  ): Promise<Session> {
    const d: SessionData = { ...this.data(s), ...patch };
    await this.write(s.key, d);
    return this.view(s.key, d);
  }

  private data(s: Session): SessionData {
    return {
      userId: s.userId,
      login: s.login,
      roles: s.roles,
      csrf: s.csrf,
      mustChangePassword: s.mustChangePassword,
      locale: s.locale,
      createdAt: s.createdAt,
      lastSeen: s.lastSeen,
      ip: s.ip,
      ...(s.scope ? { scope: s.scope, handoffId: s.handoffId, desktopKey: s.desktopKey } : {}),
    };
  }

  async destroy(key: string): Promise<boolean> {
    const res = await this.prisma.session.deleteMany({ where: { key } });
    return res.count === 1;
  }

  async destroyLinked(desktopKey: string): Promise<number> {
    const res = await this.prisma.session.deleteMany({
      where: { data: { path: ['desktopKey'], equals: desktopKey } },
    });
    return res.count;
  }

  async destroyAllForUser(userId: string, except?: string): Promise<number> {
    const res = await this.prisma.session.deleteMany({
      where: { userId, ...(except ? { key: { not: except } } : {}) },
    });
    return res.count;
  }

  private async expire(key: string, d: SessionData): Promise<void> {
    if (!(await this.destroy(key))) return;
    const reason: ExpiryReason = Date.now() >= d.createdAt + this.limits(d).absolute ? 'absolute' : 'idle';
    await this.audit.record({
      action: 'session_expired',
      user: { id: d.userId, login: d.login },
      objectType: 'user',
      objectId: d.userId,
      details: {
        reason,
        idleMinutes: this.limits(d).idle / 60_000,
        ...(d.scope ? { scope: d.scope, handoffId: d.handoffId } : {}),
      },
      ip: d.ip,
    });
  }

  async sweep(): Promise<number> {
    let n = 0;
    try {
      const due = await this.prisma.session.findMany({ where: { deadline: { lte: new Date() } }, take: 500 });
      for (const row of due) {
        await this.expire(row.key, row.data as unknown as SessionData);
        n++;
      }
    } catch (e) {
      this.log.warn(`обхід сесій: ${(e as Error).message}`);
    }
    return n;
  }
}
