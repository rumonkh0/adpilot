import { createHmac } from 'crypto';
import { PasswordStringSchema, RuntimeModeSchema } from '@adpilot/shared';
import { z } from 'zod';

const RawEnvSchema = z.object({
  MODE: RuntimeModeSchema.default('demo'),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_TOKEN: z.string().min(1).default('adpilot-demo-token'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://adpilot:adpilot@localhost:5433/adpilot?schema=public'),
  ENCRYPTION_KEY: z.string().optional(),
  GUARDRAIL_MAX_DAILY_BUDGET_MICROS: z
    .string()
    .regex(/^\d+$/)
    .default('50000000'),
  GUARDRAIL_MAX_CHANGE_PCT: z.coerce.number().int().min(1).max(500).default(20),

  GOOGLE_ADS_API_VERSION: z.string().default('v26'),
  GOOGLE_ADS_CLIENT_ID: z.string().optional(),
  GOOGLE_ADS_CLIENT_SECRET: z.string().optional(),
  GOOGLE_ADS_REFRESH_TOKEN: z.string().optional(),
  GOOGLE_ADS_DEVELOPER_TOKEN: z.string().optional(),
  GOOGLE_ADS_LOGIN_CUSTOMER_ID: z.string().optional(),
  GOOGLE_ADS_CUSTOMER_ID: z.string().optional(),

  META_GRAPH_API_VERSION: z.string().default('v22.0'),
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_SYSTEM_USER_TOKEN: z.string().optional(),
  META_AD_ACCOUNT_ID: z.string().optional(),

  // Optional Phase 2 Google Analytics 4 (GA4) & Google Search Console (GSC)
  GA4_PROPERTY_ID: z.string().optional(),
  GA4_REFRESH_TOKEN: z.string().optional(),
  GSC_SITE_URL: z.string().optional(),
  GSC_REFRESH_TOKEN: z.string().optional(),
  ENABLE_PHASE2_CRON: z.enum(['true', 'false']).default('true'),
  WEBHOOK_SECRET: z.string().min(16).optional(),

  // Authentication & Admin Bootstrap
  JWT_SECRET: z.string().min(32).optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AUTH_ALLOW_STATIC_API_TOKEN: z.enum(['true', 'false']).default('true'),
  ADMIN_EMAIL: z.string().trim().email().max(255).optional(),
  ADMIN_PASSWORD: PasswordStringSchema.optional(),
  ADMIN_NAME: z.string().trim().min(1).max(120).default('AdPilot Admin'),
});

export type AppEnvConfig = z.infer<typeof RawEnvSchema>;

export const APP_ENV_CONFIG = Symbol('APP_ENV_CONFIG');

export function validateEnvConfig(rawEnv: Record<string, string | undefined>): AppEnvConfig {
  const normalized: Record<string, string | undefined> = { ...rawEnv };
  for (const [k, v] of Object.entries(normalized)) {
    if (v === '') {
      normalized[k] = undefined;
    }
  }

  const parsed = RawEnvSchema.parse(normalized);

  if (Boolean(parsed.ADMIN_EMAIL) !== Boolean(parsed.ADMIN_PASSWORD)) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must both be provided together.');
  }

  if (parsed.MODE === 'live') {
    if (!parsed.ENCRYPTION_KEY) {
      throw new Error('MODE=live requires ENCRYPTION_KEY (32-byte base64) to be configured.');
    }

    const hasGoogle =
      Boolean(parsed.GOOGLE_ADS_CLIENT_ID) &&
      Boolean(parsed.GOOGLE_ADS_CLIENT_SECRET) &&
      Boolean(parsed.GOOGLE_ADS_REFRESH_TOKEN) &&
      Boolean(parsed.GOOGLE_ADS_DEVELOPER_TOKEN) &&
      Boolean(parsed.GOOGLE_ADS_CUSTOMER_ID);

    const hasMeta =
      Boolean(parsed.META_APP_ID) &&
      Boolean(parsed.META_APP_SECRET) &&
      Boolean(parsed.META_SYSTEM_USER_TOKEN) &&
      Boolean(parsed.META_AD_ACCOUNT_ID);

    if (!hasGoogle && !hasMeta) {
      throw new Error(
        'MODE=live requires complete credentials for at least one platform (Google Ads or Meta Ads).',
      );
    }
  }

  return parsed;
}

export function resolveJwtSigningSecret(config: AppEnvConfig): Buffer {
  const baseKey = config.JWT_SECRET ?? config.ENCRYPTION_KEY ?? config.API_TOKEN;
  const domain = config.JWT_SECRET ? 'adpilot:jwt-signing:v1' : 'adpilot:jwt-fallback:v1';
  return createHmac('sha256', baseKey).update(domain).digest();
}
