import { ipAddress, rewrite } from '@vercel/functions';

import deploy from './deploy.config.json';

declare const process: { env: Record<string, string | undefined> };

export const config = { matcher: '/api/:path*' };

export const CLIENT_IP_HEADER = 'x-client-ip';
export const PROXY_AUTH_HEADER = 'x-proxy-auth';

export function proxied(
  request: Request,
  secret: string | undefined,
  apiOrigin = deploy.apiOrigin,
): Response {
  if (!secret)
    return Response.json(
      { code: 'PROXY_MISCONFIGURED', message: 'PROXY_SECRET is not set' },
      { status: 503 },
    );
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, apiOrigin);
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  headers.delete(PROXY_AUTH_HEADER);
  const ip = ipAddress(request) ?? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim();
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  headers.set(PROXY_AUTH_HEADER, secret);
  return rewrite(target, { request: { headers } });
}

export default function middleware(request: Request): Response {
  return proxied(request, process.env.PROXY_SECRET);
}
