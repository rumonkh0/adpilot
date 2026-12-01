import { DbMode, Platform, RuntimeMode } from '@adpilot/shared';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../common/config/env.config';
import { ConnectionUnavailableError } from '../common/errors/adpilot.error';
import { CircuitBreaker } from '../common/resilience/circuit-breaker';
import { ApiCallLogEntry, ApiCallLogWriter } from '../common/resilience/http-client';
import { TokenBucketRateLimiter } from '../common/resilience/rate-limiter';
import { PrismaService } from '../prisma/prisma.service';
import { GoogleAdapter } from './google/google.adapter';
import { GoogleAdsCredentials } from './google/google.types';
import { MetaAdapter } from './meta/meta.adapter';
import { MetaAdsCredentials } from './meta/meta.types';
import { getCachedMockDataset, MockDataset } from './mock/generator/mock-dataset';
import { MockAdapter } from './mock/mock.adapter';
import { PLATFORM_ADAPTERS, PlatformAdapter } from './platform-adapter.interface';

export type PlatformAdapterMap = Readonly<Record<Platform, PlatformAdapter>>;

export type PlatformCredentialsOverride = GoogleAdsCredentials | MetaAdsCredentials;

function normalizeMode(mode: RuntimeMode | DbMode): RuntimeMode {
  return mode.toLowerCase() as RuntimeMode;
}

function toDbMode(mode: RuntimeMode): DbMode {
  return mode.toUpperCase() as DbMode;
}

@Injectable()
export class AdapterFactory {
  private readonly mockAdapters: PlatformAdapterMap;
  private readonly rateLimiters: Record<Platform, TokenBucketRateLimiter>;
  private readonly circuitBreakers: Record<Platform, CircuitBreaker>;

  constructor(
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
    @Inject(PLATFORM_ADAPTERS) defaultAdapters: PlatformAdapterMap,
    @Optional() private readonly prisma?: PrismaService,
  ) {
    this.mockAdapters = defaultAdapters;
    this.rateLimiters = {
      GOOGLE: new TokenBucketRateLimiter({ capacity: 15, refillTokensPerSecond: 10 }),
      META: new TokenBucketRateLimiter({ capacity: 10, refillTokensPerSecond: 5 }),
    };
    this.circuitBreakers = {
      GOOGLE: new CircuitBreaker({ platform: 'GOOGLE', failureThreshold: 5 }),
      META: new CircuitBreaker({ platform: 'META', failureThreshold: 5 }),
    };
  }

  private createApiCallLogger(): ApiCallLogWriter | undefined {
    if (!this.prisma) return undefined;
    const prisma = this.prisma;
    return async (entry: ApiCallLogEntry) => {
      try {
        await prisma.apiCallLog.create({
          data: {
            platform: entry.platform,
            mode: entry.mode,
            endpoint: entry.endpoint,
            statusCode: entry.statusCode,
            latencyMs: entry.latencyMs,
            retryCount: entry.retryCount,
            error: entry.error,
            requestId: entry.requestId ?? null,
          },
        });
      } catch {
        // Logging failure must never break platform operations
      }
    };
  }

  private resolveGoogleCredentials(override?: PlatformCredentialsOverride): GoogleAdsCredentials {
    if (override && 'developerToken' in override) {
      return override;
    }

    const {
      GOOGLE_ADS_CLIENT_ID,
      GOOGLE_ADS_CLIENT_SECRET,
      GOOGLE_ADS_REFRESH_TOKEN,
      GOOGLE_ADS_DEVELOPER_TOKEN,
      GOOGLE_ADS_CUSTOMER_ID,
      GOOGLE_ADS_LOGIN_CUSTOMER_ID,
    } = this.envConfig;

    if (
      !GOOGLE_ADS_CLIENT_ID ||
      !GOOGLE_ADS_CLIENT_SECRET ||
      !GOOGLE_ADS_REFRESH_TOKEN ||
      !GOOGLE_ADS_DEVELOPER_TOKEN ||
      !GOOGLE_ADS_CUSTOMER_ID
    ) {
      throw new ConnectionUnavailableError(
        'Google Ads credentials are incomplete. Provide client ID/secret, refresh token, developer token, and customer ID.',
        { platform: 'GOOGLE' },
      );
    }

    return {
      clientId: GOOGLE_ADS_CLIENT_ID,
      clientSecret: GOOGLE_ADS_CLIENT_SECRET,
      refreshToken: GOOGLE_ADS_REFRESH_TOKEN,
      developerToken: GOOGLE_ADS_DEVELOPER_TOKEN,
      customerId: GOOGLE_ADS_CUSTOMER_ID,
      loginCustomerId: GOOGLE_ADS_LOGIN_CUSTOMER_ID,
    };
  }

  private resolveMetaCredentials(override?: PlatformCredentialsOverride): MetaAdsCredentials {
    if (override && 'systemUserToken' in override) {
      return override;
    }

    const { META_APP_ID, META_APP_SECRET, META_SYSTEM_USER_TOKEN, META_AD_ACCOUNT_ID } =
      this.envConfig;

    if (!META_APP_ID || !META_APP_SECRET || !META_SYSTEM_USER_TOKEN || !META_AD_ACCOUNT_ID) {
      throw new ConnectionUnavailableError(
        'Meta Ads credentials are incomplete. Provide app ID/secret, System User token, and ad account ID.',
        { platform: 'META' },
      );
    }

    return {
      appId: META_APP_ID,
      appSecret: META_APP_SECRET,
      systemUserToken: META_SYSTEM_USER_TOKEN,
      adAccountId: META_AD_ACCOUNT_ID,
    };
  }

  getAdapter(
    platform: Platform,
    modeOverride?: RuntimeMode | DbMode,
    credentialsOverride?: PlatformCredentialsOverride,
  ): PlatformAdapter {
    const resolvedMode = normalizeMode(modeOverride ?? this.envConfig.MODE);

    if (resolvedMode === 'demo') {
      return this.mockAdapters[platform];
    }

    const dbMode = toDbMode(resolvedMode);
    const apiCallLogger = this.createApiCallLogger();

    if (platform === 'GOOGLE') {
      return new GoogleAdapter({
        credentials: this.resolveGoogleCredentials(credentialsOverride),
        mode: dbMode,
        apiVersion: this.envConfig.GOOGLE_ADS_API_VERSION,
        rateLimiter: this.rateLimiters.GOOGLE,
        circuitBreaker: this.circuitBreakers.GOOGLE,
        apiCallLogger,
      });
    }

    return new MetaAdapter({
      credentials: this.resolveMetaCredentials(credentialsOverride),
      mode: dbMode,
      apiVersion: this.envConfig.META_GRAPH_API_VERSION,
      rateLimiter: this.rateLimiters.META,
      circuitBreaker: this.circuitBreakers.META,
      apiCallLogger,
    });
  }

  getMockDataset(): MockDataset {
    return getCachedMockDataset();
  }
}

export function createDefaultAdaptersForMode(_mode: RuntimeMode): PlatformAdapterMap {
  const dataset = getCachedMockDataset();
  return {
    GOOGLE: new MockAdapter('GOOGLE', dataset),
    META: new MockAdapter('META', dataset),
  };
}
