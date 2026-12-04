import { validateEnvConfig } from './env.config';

describe('validateEnvConfig', () => {
  it('defaults MODE to demo when omitted', () => {
    const cfg = validateEnvConfig({});
    expect(cfg.MODE).toBe('demo');
    expect(cfg.APP_PORT).toBe(4000);
    expect(cfg.GUARDRAIL_MAX_DAILY_BUDGET_MICROS).toBe('50000000');
    expect(cfg.GUARDRAIL_MAX_CHANGE_PCT).toBe(20);
    expect(cfg.ENABLE_PHASE2_CRON).toBe('true');
    expect(cfg.WORKSPACE_TIMEZONE).toBe('Asia/Dhaka');
    expect(cfg.SYNC_INCREMENTAL_LOOKBACK_DAYS).toBe(7);
    expect(cfg.SYNC_ATTRIBUTION_REFRESH_DAYS).toBe(28);
    expect(cfg.ACCESS_TOKEN_TTL_SECONDS).toBe(900);
    expect(cfg.REFRESH_TOKEN_TTL_DAYS).toBe(30);
    expect(cfg.AUTH_ALLOW_STATIC_API_TOKEN).toBe('true');
  });

  it('validates timezone and sync lookback env overrides', () => {
    expect(() => validateEnvConfig({ WORKSPACE_TIMEZONE: 'Mars/Olympus' })).toThrow(
      'WORKSPACE_TIMEZONE',
    );
    const cfg = validateEnvConfig({
      WORKSPACE_TIMEZONE: 'America/New_York',
      SYNC_INCREMENTAL_LOOKBACK_DAYS: '10',
      SYNC_ATTRIBUTION_REFRESH_DAYS: '30',
    });
    expect(cfg.WORKSPACE_TIMEZONE).toBe('America/New_York');
    expect(cfg.SYNC_INCREMENTAL_LOOKBACK_DAYS).toBe(10);
    expect(cfg.SYNC_ATTRIBUTION_REFRESH_DAYS).toBe(30);
  });

  it('validates auth env config constraints cleanly', () => {
    expect(() => validateEnvConfig({ JWT_SECRET: 'too-short' })).toThrow();
    expect(() => validateEnvConfig({ ADMIN_EMAIL: 'admin@globalbrand.com.bd' })).toThrow(
      'ADMIN_EMAIL and ADMIN_PASSWORD must both be provided together',
    );
    expect(() =>
      validateEnvConfig({
        ADMIN_EMAIL: 'admin@globalbrand.com.bd',
        ADMIN_PASSWORD: 'weak',
      }),
    ).toThrow();

    const cfg = validateEnvConfig({
      JWT_SECRET: 'super-secret-jwt-key-32-chars-minimum-length',
      ACCESS_TOKEN_TTL_SECONDS: '1800',
      REFRESH_TOKEN_TTL_DAYS: '14',
      AUTH_ALLOW_STATIC_API_TOKEN: 'false',
      ADMIN_EMAIL: 'admin@globalbrand.com.bd',
      ADMIN_PASSWORD: 'StrongAdminPassword123',
      ADMIN_NAME: 'Global Brand Admin',
    });
    expect(cfg.ACCESS_TOKEN_TTL_SECONDS).toBe(1800);
    expect(cfg.REFRESH_TOKEN_TTL_DAYS).toBe(14);
    expect(cfg.AUTH_ALLOW_STATIC_API_TOKEN).toBe('false');
    expect(cfg.ADMIN_NAME).toBe('Global Brand Admin');
  });

  it('validates WEBHOOK_SECRET minimum length and ENABLE_PHASE2_CRON toggle', () => {
    expect(() => validateEnvConfig({ WEBHOOK_SECRET: 'short' })).toThrow();
    const cfg = validateEnvConfig({
      WEBHOOK_SECRET: 'super-secret-webhook-key-1234',
      ENABLE_PHASE2_CRON: 'false',
    });
    expect(cfg.WEBHOOK_SECRET).toBe('super-secret-webhook-key-1234');
    expect(cfg.ENABLE_PHASE2_CRON).toBe('false');
  });

  it('refuses to start in MODE=live without encryption key or JWT_SECRET, but allows DB-stored platform credentials', () => {
    expect(() => validateEnvConfig({ MODE: 'live' })).toThrow('MODE=live requires ENCRYPTION_KEY');

    expect(() =>
      validateEnvConfig({
        MODE: 'live',
        ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      }),
    ).toThrow('MODE=live requires JWT_SECRET');

    const dbVaultLiveCfg = validateEnvConfig({
      MODE: 'live',
      ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      JWT_SECRET: 'live-jwt-signing-secret-at-least-32-chars',
      WORKSPACE_CURRENCY: 'BDT',
      DEFAULT_COGS_PCT: '65',
    });
    expect(dbVaultLiveCfg.MODE).toBe('live');
    expect(dbVaultLiveCfg.AUTH_ALLOW_STATIC_API_TOKEN).toBe('false');
    expect(dbVaultLiveCfg.WORKSPACE_CURRENCY).toBe('BDT');
    expect(dbVaultLiveCfg.DEFAULT_COGS_PCT).toBe(65);
  });

  it('accepts MODE=live when ENCRYPTION_KEY, JWT_SECRET, and Meta credentials are provided', () => {
    const cfg = validateEnvConfig({
      MODE: 'live',
      ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      JWT_SECRET: 'live-jwt-signing-secret-at-least-32-chars',
      META_APP_ID: 'app_1',
      META_APP_SECRET: 'sec_1',
      META_SYSTEM_USER_TOKEN: 'tok_1',
      META_AD_ACCOUNT_ID: 'act_123',
    });
    expect(cfg.MODE).toBe('live');
    expect(cfg.AUTH_ALLOW_STATIC_API_TOKEN).toBe('false');
  });
});
