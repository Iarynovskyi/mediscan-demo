import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { APP_CONFIG, type AppConfig } from '../config/config';
import { type AuthedRequest, captureToken, MUTATING, originAllowed, sessionToken } from './http';
import {
  ALLOW_PENDING_PASSWORD,
  CAPTURE_ONLY,
  hasRole,
  IS_PUBLIC,
  type Role,
  ROLES_KEY,
  SKIP_TOUCH,
} from './roles';
import type { Session } from './session.store';
import { safeEqual, SessionStore } from './session.store';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionStore,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (ctx.getType() !== 'http') return true;
    const targets = [ctx.getHandler(), ctx.getClass()];
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const mutating = MUTATING.has(req.method);
    if (mutating && !originAllowed(req, this.config)) {
      throw new ForbiddenException({ message: 'Cross-site request rejected', code: 'BAD_ORIGIN' });
    }
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    if (this.reflector.getAllAndOverride<boolean>(CAPTURE_ONLY, targets)) {
      let phone = await this.sessions.get(captureToken(req));
      if (phone?.scope !== 'capture')
        throw new UnauthorizedException({
          message: 'Phone is not connected',
          code: 'CAPTURE_UNAUTHENTICATED',
        });
      this.checkCsrf(req, phone, mutating);
      phone = await this.sessions.touch(phone, mutating ? 0 : 60_000);
      req.auth = phone;
      return true;
    }

    let session = await this.sessions.get(sessionToken(req));
    if (!session) {
      if ((await this.sessions.get(captureToken(req)))?.scope === 'capture') throw this.captureDenied();
      throw new UnauthorizedException({ message: 'Sign in required', code: 'UNAUTHENTICATED' });
    }
    if (session.scope === 'capture') throw this.captureDenied();
    this.checkCsrf(req, session, mutating);
    if (
      session.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets)
    ) {
      throw new ForbiddenException({
        message: 'Change your password first: it was reset by an administrator',
        code: 'PASSWORD_CHANGE_REQUIRED',
      });
    }
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, targets);
    if (roles?.length && !hasRole(session.roles, ...roles)) {
      throw new ForbiddenException({
        message: 'Not enough permissions for this action',
        code: 'FORBIDDEN_ROLE',
      });
    }
    if (mutating && !this.reflector.getAllAndOverride<boolean>(SKIP_TOUCH, targets)) {
      session = await this.sessions.touch(session);
    }
    req.auth = session;
    return true;
  }

  private checkCsrf(req: AuthedRequest, s: Session, mutating: boolean): void {
    if (!mutating) return;
    const token = req.headers['x-csrf-token'];
    if (typeof token !== 'string' || !safeEqual(token, s.csrf)) {
      throw new ForbiddenException({ message: 'Invalid CSRF token. Reload the page.', code: 'CSRF' });
    }
  }

  private captureDenied(): ForbiddenException {
    return new ForbiddenException({
      message: 'A phone connected by QR code can only send images',
      code: 'CAPTURE_SCOPE',
    });
  }
}
