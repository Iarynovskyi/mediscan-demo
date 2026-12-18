import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';

import type { NextFunction, Request, Response } from 'express';

import type { AppConfig } from '../config/config';
import { apiError } from './api-error';

export const CLIENT_IP_HEADER = 'x-client-ip';
export const PROXY_AUTH_HEADER = 'x-proxy-auth';
const OPEN_PATHS = new Set(['/api/health', '/api/health/deep']);

const digest = (v: string) => createHash('sha256').update(v).digest();

export function signedByProxy(header: unknown, secret: string | undefined): boolean {
  if (!secret || typeof header !== 'string' || !header) return false;
  return timingSafeEqual(digest(header), digest(secret));
}

function normalize(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const v = raw.trim();
  const ip = v.startsWith('::ffff:') && isIP(v.slice(7)) === 4 ? v.slice(7) : v;
  return isIP(ip) ? ip : undefined;
}

function setIp(req: Request, ip: string | undefined): void {
  Object.defineProperty(req, 'ip', { value: ip, configurable: true, enumerable: true });
}

export function proxyGate(config: Pick<AppConfig, 'NODE_ENV' | 'PROXY_SECRET'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (signedByProxy(req.headers[PROXY_AUTH_HEADER], config.PROXY_SECRET)) {
      setIp(req, normalize(req.headers[CLIENT_IP_HEADER]));
      return next();
    }
    const path = req.path.replace(/\/+$/, '');
    if (config.NODE_ENV === 'production' && !OPEN_PATHS.has(path)) {
      res
        .status(403)
        .json(apiError('PROXY_REQUIRED', 'Requests are accepted only through the MediScan web app.'));
      return;
    }
    setIp(req, normalize(req.socket.remoteAddress));
    next();
  };
}
