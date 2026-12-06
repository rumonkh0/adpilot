import { createHmac } from 'crypto';
import { CurrencyCodeSchema, PasswordStringSchema, RuntimeModeSchema } from '@adpilot/shared';
import { z } from 'zod';
import { isValidIanaTimeZone } from '../dates/date.utils';

export const DEFAULT_META_GRAPH_VERSION = 'v26.0';

const RawEnvSchema = z.object({
  MODE: RuntimeModeSchema.default('demo'),
  APP_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_TOKEN: z.string().min(1).default('adpilot-demo-token'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://adpilot:adpilot@localhost:5433/adpilot?schema=public'),
  ENCRYPTION_KEY: z.string().optional(),
  WORKSPACE_CURRENCY: CurrencyCodeSchema.default('USD'),
  WORKSPACE_TIMEZONE: z
    .string()
    .trim()
    .min(1)
    .default('Asia/Dhaka')
    .refine(isValidIanaTimeZone, 'WORKSPACE_TIMEZONE must be a valid IANA timezone.'),
  DEFAULT_COGS_PCT: z.coerce.number().min(0).max(100).default(60),
  SYNC_INCREMENTAL_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(60).default(7),
  SYNC_ATTRIBUTION_REFRESH_DAYS: z.coerce.number().int().min(7).max(90).default(28),
  CORS_ORIGINS: z.string().optional(),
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

  META_GRAPH_API_VERSION: z.string().regex(/^v\d+\.0$/).default(DEFAULT_META_GRAPH_VERSION),
  META_APP_ID: z.string().optional(),
  META_APP_SECRET: z.string().optional(),
  META_SYSTEM_USER_TOKEN: z.string().optional(),
  META_AD_ACCOUNT_ID: z.string().optional(),

  // Optional Google Analytics 4 (GA4) & Google Search Console (GSC)
  GA4_CLIENT_ID: z.string().optional(),
  GA4_CLIENT_SECRET: z.string().optional(),
  GA4_PROPERTY_ID: z.string().optional(),
  GA4_REFRESH_TOKEN: z.string().optional(),
  GSC_CLIENT_ID: z.string().optional(),
  GSC_CLIENT_SECRET: z.string().optional(),
  GSC_SITE_URL: z.string().optional(),
  GSC_REFRESH_TOKEN: z.string().optional(),
  ENABLE_PHASE2_CRON: z.enum(['true', 'false']).default('true'),
  WEBHOOK_SECRET: z.string().min(16).optional(),

  // Authentication & Admin Bootstrap
  JWT_SECRET: z.string().min(32).optional(),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  AUTH_ALLOW_STATIC_API_TOKEN: z.enum(['true', 'false']).optional(),
  ADMIN_EMAIL: z.string().trim().email().max(255).optional(),
  ADMIN_PASSWORD: PasswordStringSchema.optional(),
  ADMIN_NAME: z.string().trim().min(1).max(120).default('AdPilot Admin'),
});

export type AppEnvConfig = Omit<z.infer<typeof RawEnvSchema>, 'AUTH_ALLOW_STATIC_API_TOKEN'> & {
  readonly AUTH_ALLOW_STATIC_API_TOKEN: 'true' | 'false';
};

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
    if (!parsed.JWT_SECRET) {
      throw new Error('MODE=live requires JWT_SECRET (min 32 characters) to be configured.');
    }
  }

  const allowStatic =
    parsed.AUTH_ALLOW_STATIC_API_TOKEN ?? (parsed.MODE === 'live' ? 'false' : 'true');

  return {
    ...parsed,
    AUTH_ALLOW_STATIC_API_TOKEN: allowStatic,
  };
}

export function resolveJwtSigningSecret(config: AppEnvConfig): Buffer {
  const baseKey = config.JWT_SECRET ?? config.ENCRYPTION_KEY ?? config.API_TOKEN;
  const domain = config.JWT_SECRET ? 'adpilot:jwt-signing:v1' : 'adpilot:jwt-fallback:v1';
  return createHmac('sha256', baseKey).update(domain).digest();
}
