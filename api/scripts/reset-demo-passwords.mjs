#!/usr/bin/env node
// Явне скидання паролів doctor / lab / admin до значень DEMO_*_PASSWORD. Засів при старті паролі не чіпає.
// Запуск: pnpm build && node scripts/with-env.mjs node scripts/reset-demo-passwords.mjs
import { existsSync } from 'node:fs';

const entry = new URL('../dist/cli/reset-demo-passwords.js', import.meta.url);
if (!existsSync(entry)) {
  console.error('Спершу зберіть API: pnpm build');
  process.exit(2);
}
await import(entry.href);
