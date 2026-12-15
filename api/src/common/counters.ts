import { Injectable } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';

export interface CounterValue {
  count: number;
  ttlMs: number;
}

@Injectable()
export class Counters {
  constructor(private readonly db: PrismaService) {}

  async incr(key: string, windowMs: number): Promise<CounterValue> {
    const rows = await this.db.$queryRaw<{ count: number; ttl_ms: number }[]>`
      INSERT INTO rate_counters (key, count, expires_at)
      VALUES (${key}, 1, now() + ${windowMs} * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET
        count = CASE WHEN rate_counters.expires_at <= now() THEN 1 ELSE rate_counters.count + 1 END,
        expires_at = CASE WHEN rate_counters.expires_at <= now() THEN EXCLUDED.expires_at
                          ELSE rate_counters.expires_at END
      RETURNING count, (extract(epoch FROM expires_at - now()) * 1000)::float8 AS ttl_ms`;
    return { count: Number(rows[0].count), ttlMs: Math.max(0, Math.round(Number(rows[0].ttl_ms))) };
  }

  async expireIn(key: string, ms: number): Promise<void> {
    await this.db.$executeRaw`
      UPDATE rate_counters SET expires_at = now() + ${ms} * interval '1 millisecond' WHERE key = ${key}`;
  }

  async ttl(key: string): Promise<number> {
    const rows = await this.db.$queryRaw<{ ttl_ms: number }[]>`
      SELECT (extract(epoch FROM expires_at - now()) * 1000)::float8 AS ttl_ms
      FROM rate_counters WHERE key = ${key} AND expires_at > now()`;
    return rows.length ? Math.max(0, Math.round(Number(rows[0].ttl_ms))) : 0;
  }

  async setIfAbsent(key: string, count: number, ttlMs: number): Promise<boolean> {
    const rows = await this.db.$queryRaw<{ key: string }[]>`
      INSERT INTO rate_counters (key, count, expires_at)
      VALUES (${key}, ${count}, now() + ${ttlMs} * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET count = EXCLUDED.count, expires_at = EXCLUDED.expires_at
        WHERE rate_counters.expires_at <= now()
      RETURNING key`;
    return rows.length > 0;
  }

  async del(key: string): Promise<void> {
    await this.db.$executeRaw`DELETE FROM rate_counters WHERE key = ${key}`;
  }

  async sweep(): Promise<number> {
    return this.db.$executeRaw`DELETE FROM rate_counters WHERE expires_at <= now()`;
  }
}
