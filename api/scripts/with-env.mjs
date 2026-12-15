#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';

const file = resolve(process.env.MEDISCAN_ENV_FILE ?? `${homedir()}/mediscan-demo.env`);
const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.error('Використання: node scripts/with-env.mjs <команда> [аргументи]');
  process.exit(2);
}
if (!existsSync(file)) {
  console.error(`Немає файлу ${file}`);
  process.exit(2);
}
const env = { ...parseEnv(readFileSync(file, 'utf8')), ...process.env };
const child = spawn(cmd, args, { stdio: 'inherit', env });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
