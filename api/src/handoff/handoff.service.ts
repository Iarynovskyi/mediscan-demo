import { createHash, randomBytes } from 'node:crypto';

import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { type Session, SessionStore } from '../auth/session.store';
import { apiError } from '../common/api-error';
import { Counters } from '../common/counters';
import type { HandoffToken } from '../generated/prisma/client';
import type { Lang } from '../i18n/messages';
import { PrismaService } from '../prisma/prisma.service';

export const HANDOFF_TTL_MS = 120_000;
export const MAX_ACTIVE_TOKENS = 3;
export const TOKENS_PER_HOUR = 10;
export const REDEEM_PER_IP = 20;
export const REDEEM_WINDOW_MS = 10 * 60_000;
const HOUR_MS = 3_600_000;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function shortDevice(ua: string | undefined): string {
  const s = ua ?? '';
  const os = /iPhone/.test(s)
    ? 'iPhone'
    : /iPad/.test(s)
      ? 'iPad'
      : /Android/.test(s)
        ? 'Android'
        : /Windows/.test(s)
          ? 'Windows'
          : /Mac OS X/.test(s)
            ? 'macOS'
            : /Linux/.test(s)
              ? 'Linux'
              : null;
  const browser = /EdgA?\//.test(s)
    ? 'Edge'
    : /SamsungBrowser\//.test(s)
      ? 'Samsung Internet'
      : /Firefox\/|FxiOS\//.test(s)
        ? 'Firefox'
        : /Chrome\/|CriOS\//.test(s)
          ? 'Chrome'
          : /Safari\//.test(s)
            ? 'Safari'
            : null;
  return [os, browser].filter(Boolean).join(' · ') || s.slice(0, 40) || '?';
}

export type HandoffState = 'waiting' | 'connected' | 'disconnected' | 'expired';

export interface HandoffStatusDto {
  id: string;
  state: HandoffState;
  expiresAt: Date;
  device: string | null;
  connectedAt: Date | null;
}

const invalid = () => new BadRequestException(apiError('HANDOFF_INVALID', 'Invalid code'));

@Injectable()
export class HandoffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionStore,
    private readonly counters: Counters,
    private readonly audit: AuditService,
  ) {}

  async create(me: Session, ip: string | null): Promise<{ id: string; token: string; expiresAt: Date }> {
    const now = new Date();
    const active = await this.prisma.handoffToken.count({
      where: { userId: me.userId, usedAt: null, expiresAt: { gt: now } },
    });
    if (active >= MAX_ACTIVE_TOKENS) {
      throw new HttpException(
        apiError('HANDOFF_TOO_MANY', 'Too many active codes: wait 2 minutes', { max: MAX_ACTIVE_TOKENS }),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const hour = await this.counters.incr(`handoff:${me.userId}`, HOUR_MS);
    if (hour.count > TOKENS_PER_HOUR) {
      throw new HttpException(
        apiError('HANDOFF_RATE_LIMITED', `At most ${TOKENS_PER_HOUR} codes per hour`, {
          max: TOKENS_PER_HOUR,
          minutes: Math.ceil(hour.ttlMs / 60_000),
        }),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const token = randomBytes(32).toString('base64url');
    const row = await this.prisma.handoffToken.create({
      data: {
        tokenHash: hashToken(token),
        userId: me.userId,
        desktopSessionId: me.key,
        expiresAt: new Date(now.getTime() + HANDOFF_TTL_MS),
      },
    });
    await this.audit.record({
      action: 'handoff_created',
      user: { id: me.userId, login: me.login },
      objectType: 'user',
      objectId: me.userId,
      details: { handoffId: row.id },
      ip,
    });
    return { id: row.id, token, expiresAt: row.expiresAt };
  }

  async redeem(
    token: unknown,
    ip: string | null,
    ua: string | undefined,
  ): Promise<{ token: string; session: Session }> {
    const tries = await this.counters.incr(`handoff-redeem:${ip ?? '?'}`, REDEEM_WINDOW_MS);
    if (tries.count > REDEEM_PER_IP) {
      throw new HttpException(
        apiError('HANDOFF_RATE_LIMITED', 'Too many attempts, try again later'),
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (typeof token !== 'string' || !TOKEN_RE.test(token)) throw invalid();
    const tokenHash = hashToken(token);
    const now = new Date();
    const used = await this.prisma.handoffToken.updateMany({
      where: { tokenHash, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    });
    if (used.count !== 1) throw invalid();
    const row = await this.prisma.handoffToken.findUnique({ where: { tokenHash }, include: { user: true } });
    if (!row?.user.isActive || !(await this.sessions.alive(row.desktopSessionId))) throw invalid();
    const device = shortDevice(ua);
    const created = await this.sessions.create(
      {
        id: row.user.id,
        login: row.user.login,
        roles: row.user.roles,
        mustChangePassword: false,
        locale: row.user.locale as Lang,
        ip,
      },
      { handoffId: row.id, desktopKey: row.desktopSessionId },
    );
    await this.prisma.handoffToken.update({
      where: { id: row.id },
      data: { phoneSessionKey: created.session.key, device, ip },
    });
    await this.audit.record({
      action: 'phone_connected',
      user: { id: row.user.id, login: row.user.login },
      objectType: 'user',
      objectId: row.user.id,
      details: { handoffId: row.id, device },
      ip,
    });
    return created;
  }

  private async own(id: string, me: Session): Promise<HandoffToken> {
    const row = await this.prisma.handoffToken.findUnique({ where: { id } });
    if (!row || row.userId !== me.userId)
      throw new NotFoundException(apiError('HANDOFF_NOT_FOUND', 'Not found'));
    return row;
  }

  private async state(row: HandoffToken): Promise<HandoffState> {
    if (row.usedAt) {
      if (row.disconnectedAt || !row.phoneSessionKey) return 'disconnected';
      return (await this.sessions.alive(row.phoneSessionKey)) ? 'connected' : 'disconnected';
    }
    return row.expiresAt.getTime() > Date.now() ? 'waiting' : 'expired';
  }

  async status(id: string, me: Session): Promise<HandoffStatusDto> {
    const row = await this.own(id, me);
    return {
      id: row.id,
      state: await this.state(row),
      expiresAt: row.expiresAt,
      device: row.device,
      connectedAt: row.usedAt,
    };
  }

  async devices(me: Session): Promise<HandoffStatusDto[]> {
    const rows = await this.prisma.handoffToken.findMany({
      where: { userId: me.userId, phoneSessionKey: { not: null }, disconnectedAt: null },
      orderBy: { usedAt: 'desc' },
      take: 10,
    });
    const out: HandoffStatusDto[] = [];
    for (const row of rows) {
      const state = await this.state(row);
      if (state === 'connected')
        out.push({
          id: row.id,
          state,
          expiresAt: row.expiresAt,
          device: row.device,
          connectedAt: row.usedAt,
        });
    }
    return out;
  }

  async disconnect(id: string, me: Session, ip: string | null): Promise<void> {
    const row = await this.own(id, me);
    if (!row.phoneSessionKey) throw new NotFoundException(apiError('HANDOFF_NOT_FOUND', 'Not found'));
    await this.sessions.destroy(row.phoneSessionKey);
    if (row.disconnectedAt) return;
    await this.prisma.handoffToken.update({ where: { id }, data: { disconnectedAt: new Date() } });
    await this.audit.record({
      action: 'phone_disconnected',
      user: { id: me.userId, login: me.login },
      objectType: 'user',
      objectId: me.userId,
      details: { handoffId: id, device: row.device },
      ip,
    });
  }

  async sweep(now = new Date()): Promise<number> {
    const res = await this.prisma.handoffToken.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - 24 * HOUR_MS) } },
    });
    return res.count;
  }
}
