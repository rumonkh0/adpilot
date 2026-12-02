import { RuntimeModeSchema } from '@adpilot/shared';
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
