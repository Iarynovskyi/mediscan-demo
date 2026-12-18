import { Global, Module } from '@nestjs/common';
import { z } from 'zod';

export const APP_CONFIG = Symbol('APP_CONFIG');

const flag = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .transform((v) => v === 'true' || v === '1')
    .default(def);

const list = (def: string) =>
  z
    .string()
    .default(def)
    .transform((v) =>
      v
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    );

const password = z.string().min(10, 'щонайменше 10 символів').optional();

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1, 'задайте DATABASE_URL (Neon, pooled)'),
  PATIENT_ID_SECRET: z.string().min(16, 'PATIENT_ID_SECRET має бути не коротшим за 16 символів'),
  HOSPITAL_TZ: z
    .string()
    .default('Europe/Kyiv')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'невідомий часовий пояс (очікується IANA, напр. Europe/Kyiv)'),

  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  SIGNED_URL_TTL_SEC: z.coerce.number().int().min(30).max(3600).default(300),

  HF_SPACE: z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'очікується owner/name'),
  HF_TOKEN: z.string().min(1, 'задайте HF_TOKEN (доступ до приватного Space)'),
  MODEL_TIMEOUT_MS: z.coerce.number().int().positive().default(120_000),
  MODEL_RETRIES: z.coerce.number().int().min(0).max(5).default(2),

  ANALYSIS_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(1),
  HEATMAP_BACKFILL: flag(true),
  HEATMAP_BACKFILL_PAUSE_SEC: z.coerce.number().min(0).default(30),
  ANALYSIS_ATTEMPTS: z.coerce.number().int().min(1).default(3),
  ANALYSIS_BACKOFF_MS: z.coerce.number().int().min(0).default(5000),

  PUBLIC_URL: z.url().default('http://localhost:5173'),
  SESSION_IDLE_MIN: z.coerce.number().positive().default(30),
  SESSION_ABSOLUTE_HOURS: z.coerce.number().positive().default(12),
  SESSION_WARN_SEC: z.coerce.number().int().positive().default(120),
  SESSION_SWEEP_MS: z.coerce.number().int().min(1000).default(60_000),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).default(5),
  LOGIN_LOCK_MIN: z.coerce.number().positive().default(15),
  LOGIN_IP_MAX_FAILS: z.coerce.number().int().min(1).default(30),
  LOGIN_IP_WINDOW_MIN: z.coerce.number().positive().default(15),
  LOGIN_IP_BLOCK_MIN: z.coerce.number().positive().default(15),
  PROXY_SECRET: z.string().min(32, 'PROXY_SECRET: щонайменше 32 символи').optional(),
  FACILITY_NAME: z.string().min(1).default('MediScan demo'),

  MAX_UPLOAD_MB: z.coerce.number().positive().max(10).default(10),
  UPLOADS_PER_USER_HOUR: z.coerce.number().int().min(1).default(20),
  UPLOADS_PER_IP_HOUR: z.coerce.number().int().min(1).default(40),
  MAX_STUDIES: z.coerce.number().int().min(20).default(300),
  RETENTION_DAYS: z.coerce.number().positive().default(7),
  CLEANUP_INTERVAL_MIN: z.coerce.number().positive().default(60),

  SEED_ON_START: flag(true),
  SEED_DIR: z.string().default('seed'),
  DEMO_DOCTOR_PASSWORD: password,
  DEMO_LAB_PASSWORD: password,
  DEMO_ADMIN_PASSWORD: password,
  DEMO_LOCK_PASSWORDS: flag(false),

  CRITICAL_CLASSES: list('Pneumothorax,Pleural Effusion,Edema'),
  HIGH_RISK_PROBABILITY: z.coerce.number().gt(0).lte(1).default(0.7),

  DEMO_SHOW_TRUTH: flag(true),
  DEMO_TRUTH_FILE: z.string().default('seed/nih_truth.jsonl'),
});

export type AppConfig = z.infer<typeof envSchema>;

const checked = envSchema.refine((c) => c.NODE_ENV !== 'production' || !!c.PROXY_SECRET, {
  path: ['PROXY_SECRET'],
  message: 'у продакшені обов’язковий (той самий, що у Vercel)',
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = checked.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Некоректні змінні середовища:\n${lines.join('\n')}`);
  }
  return parsed.data;
}

@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: (): AppConfig => loadConfig() }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
