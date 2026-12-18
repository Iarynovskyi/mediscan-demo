#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function vercelConfig({ apiOrigin, imageOrigins }) {
  const api = new URL(apiOrigin);
  if (api.protocol !== 'https:' || api.pathname !== '/')
    throw new Error(`apiOrigin: лише https://host, без шляху: ${apiOrigin}`);
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${imageOrigins.join(' ')}`,
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return {
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: 'vite',
    buildCommand: 'pnpm build',
    outputDirectory: 'dist',
    rewrites: [{ source: '/((?!api/|assets/).*)', destination: '/index.html' }],
    headers: [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
      {
        source: '/assets/(.*)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ],
  };
}

export const readDeployConfig = () => JSON.parse(readFileSync(join(ROOT, 'deploy.config.json'), 'utf8'));
export const render = (cfg) => `${JSON.stringify(vercelConfig(cfg), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = render(readDeployConfig());
  const path = join(ROOT, 'vercel.json');
  if (process.argv.includes('--check')) {
    if (
      !readFileSync(join(ROOT, 'middleware.ts'), 'utf8').includes(
        `API_ORIGIN = '${readDeployConfig().apiOrigin}'`,
      )
    ) {
      console.error('middleware.ts: API_ORIGIN не відповідає deploy.config.json (apiOrigin)');
      process.exit(1);
    }
    if (readFileSync(path, 'utf8') !== out) {
      console.error('vercel.json не відповідає deploy.config.json: запустіть pnpm vercel:config');
      process.exit(1);
    }
    console.log('vercel.json: ок');
  } else {
    writeFileSync(path, out);
    console.log('vercel.json оновлено');
  }
}
