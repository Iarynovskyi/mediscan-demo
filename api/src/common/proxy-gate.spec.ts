import type { NextFunction, Request, Response } from 'express';

import { proxyGate, signedByProxy } from './proxy-gate';

const SECRET = 'p'.repeat(40);

function run(
  env: 'production' | 'development',
  path: string,
  headers: Record<string, string>,
  remote = '10.0.0.9',
) {
  const req = { path, headers, socket: { remoteAddress: remote } } as unknown as Request;
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };
  const next = jest.fn() as NextFunction;
  proxyGate({ NODE_ENV: env, PROXY_SECRET: SECRET })(req, res as unknown as Response, next);
  return { req, res, next };
}

describe('proxyGate: IP клієнта лише від нашого проксі', () => {
  it('підписаний запит: IP з X-Client-IP', () => {
    const { req, next } = run('production', '/api/auth/login', {
      'x-proxy-auth': SECRET,
      'x-client-ip': '203.0.113.7',
      'x-forwarded-for': '104.22.1.1',
    });
    expect(next).toHaveBeenCalled();
    expect(req.ip).toBe('203.0.113.7');
  });

  it('підписаний запит з IPv4-mapped адресою: звичайний IPv4; сміття замість IP: без IP', () => {
    expect(
      run('production', '/api/x', { 'x-proxy-auth': SECRET, 'x-client-ip': '::ffff:198.51.100.2' }).req.ip,
    ).toBe('198.51.100.2');
    expect(
      run('production', '/api/x', { 'x-proxy-auth': SECRET, 'x-client-ip': 'evil' }).req.ip,
    ).toBeUndefined();
  });

  it.each([
    ['без підпису', {}],
    ['чужий підпис', { 'x-proxy-auth': 'q'.repeat(40) }],
    ['підпис іншої довжини', { 'x-proxy-auth': SECRET.slice(1) }],
  ])('продакшен, %s: 403, далі не йде', (_name, auth) => {
    const { res, next } = run('production', '/api/studies', { ...auth, 'x-client-ip': '203.0.113.7' });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'PROXY_REQUIRED' }));
  });

  it.each(['/api/health', '/api/health/deep', '/api/health/'])(
    'продакшен, %s без підпису: пропускає',
    (path) => {
      const { next, res } = run('production', path, {});
      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    },
  );

  it('підроблений X-Client-IP з браузера не стає IP клієнта (розробка: IP з’єднання)', () => {
    const { req, next } = run(
      'development',
      '/api/auth/login',
      { 'x-client-ip': '1.2.3.4' },
      '::ffff:127.0.0.1',
    );
    expect(next).toHaveBeenCalled();
    expect(req.ip).toBe('127.0.0.1');
  });

  it('без PROXY_SECRET підпис не приймається', () => {
    expect(signedByProxy('', undefined)).toBe(false);
    expect(signedByProxy('anything', undefined)).toBe(false);
    expect(signedByProxy(['a'], SECRET)).toBe(false);
  });
});
