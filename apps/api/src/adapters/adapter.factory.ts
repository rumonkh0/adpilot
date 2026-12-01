import { DbMode, Platform, RuntimeMode } from '@adpilot/shared';
import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../common/config/env.config';
import { ConnectionUnavailableError } from '../common/errors/adpilot.error';
import { getCachedMockDataset, MockDataset } from './mock/generator/mock-dataset';
import { MockAdapter } from './mock/mock.adapter';
import { PLATFORM_ADAPTERS, PlatformAdapter } from './platform-adapter.interface';

export type PlatformAdapterMap = Readonly<Record<Platform, PlatformAdapter>>;

function normalizeMode(mode: RuntimeMode | DbMode): RuntimeMode {
  return mode.toLowerCase() as RuntimeMode;
}

@Injectable()
export class AdapterFactory {
  private readonly mockAdapters: PlatformAdapterMap;

  constructor(
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
    @Inject(PLATFORM_ADAPTERS) defaultAdapters: PlatformAdapterMap,
  ) {
    this.mockAdapters = defaultAdapters;
  }

  getAdapter(platform: Platform, modeOverride?: RuntimeMode | DbMode): PlatformAdapter {
    const resolvedMode = normalizeMode(modeOverride ?? this.envConfig.MODE);

    if (resolvedMode === 'demo') {
      return this.mockAdapters[platform];
    }

    throw new ConnectionUnavailableError(
      `Real ${platform} adapter for mode "${resolvedMode}" is scheduled for Milestone M5. Use MODE=demo until credentials and live adapters are wired.`,
      { platform, mode: resolvedMode },
    );
  }

  getMockDataset(): MockDataset {
    return getCachedMockDataset();
  }
}

export function createDefaultAdaptersForMode(mode: RuntimeMode): PlatformAdapterMap {
  const dataset = getCachedMockDataset();
  if (mode === 'demo') {
    return {
      GOOGLE: new MockAdapter('GOOGLE', dataset),
      META: new MockAdapter('META', dataset),
    };
  }

  // Fallback map until M5 provides GoogleAdapter & MetaAdapter
  return {
    GOOGLE: new MockAdapter('GOOGLE', dataset),
    META: new MockAdapter('META', dataset),
  };
}
