import { hashPassword, passwordProblem } from '../auth/password';
import type { PrismaClient } from '../generated/prisma/client';
import { DEMO_USERS } from './demo-users';

type Db = Pick<PrismaClient, 'user' | 'session' | 'auditLog'>;

export interface ResetResult {
  login: string;
  result: 'created' | 'reset' | 'skipped';
  sessionsClosed?: number;
}

export async function resetDemoPasswords(db: Db, env: NodeJS.ProcessEnv): Promise<ResetResult[]> {
  const out: ResetResult[] = [];
  for (const u of DEMO_USERS) {
    const password = env[u.env];
    if (!password) {
      out.push({ login: u.login, result: 'skipped' });
      continue;
    }
    const problem = passwordProblem(password, u.login);
    if (problem) throw new Error(`${u.env}: ${problem.message}`);
    const passwordHash = await hashPassword(password);
    const existing = await db.user.findUnique({ where: { login: u.login } });
    if (!existing) {
      const created = await db.user.create({ data: { login: u.login, roles: u.roles, passwordHash } });
      await db.auditLog.create({
        data: {
          action: 'user_created',
          objectType: 'user',
          objectId: created.id,
          details: { login: u.login, roles: u.roles, via: 'reset-demo-passwords' },
        },
      });
      out.push({ login: u.login, result: 'created' });
      continue;
    }
    await db.user.update({
      where: { id: existing.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        failedLogins: 0,
        lockedUntil: null,
        passwordChangedAt: new Date(),
      },
    });
    const { count } = await db.session.deleteMany({ where: { userId: existing.id } });
    await db.auditLog.create({
      data: {
        action: 'password_reset',
        objectType: 'user',
        objectId: existing.id,
        details: { login: u.login, sessionsClosed: count, via: 'reset-demo-passwords' },
      },
    });
    out.push({ login: u.login, result: 'reset', sessionsClosed: count });
  }
  return out;
}
