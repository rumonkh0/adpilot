import { validateEnvConfig } from './env.config';

describe('validateEnvConfig', () => {
  it('defaults MODE to demo when omitted', () => {
    const cfg = validateEnvConfig({});
    expect(cfg.MODE).toBe('demo');
    expect(cfg.APP_PORT).toBe(4000);
    expect(cfg.GUARDRAIL_MAX_DAILY_BUDGET_MICROS).toBe('50000000');
    expect(cfg.GUARDRAIL_MAX_CHANGE_PCT).toBe(20);
    expect(cfg.ENABLE_PHASE2_CRON).toBe('true');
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

  it('refuses to start in MODE=live without encryption key or platform credentials', () => {
    expect(() => validateEnvConfig({ MODE: 'live' })).toThrow('MODE=live requires ENCRYPTION_KEY');

    expect(() =>
      validateEnvConfig({
        MODE: 'live',
        ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      }),
    ).toThrow('MODE=live requires complete credentials for at least one platform');
  });

  it('accepts MODE=live when ENCRYPTION_KEY and Meta credentials are provided', () => {
    const cfg = validateEnvConfig({
      MODE: 'live',
      ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
      META_APP_ID: 'app_1',
      META_APP_SECRET: 'sec_1',
      META_SYSTEM_USER_TOKEN: 'tok_1',
      META_AD_ACCOUNT_ID: 'act_123',
    });
    expect(cfg.MODE).toBe('live');
  });
});
