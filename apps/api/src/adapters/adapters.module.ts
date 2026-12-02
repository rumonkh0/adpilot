import { Global, Module } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../common/config/env.config';
import { AdapterFactory, createDefaultAdaptersForMode } from './adapter.factory';
import { DefaultMarketingSourceFactory } from './google-marketing/marketing-source.factory';
import { MARKETING_SOURCE_FACTORY } from './google-marketing/marketing-sources';
import { PLATFORM_ADAPTERS } from './platform-adapter.interface';

@Global()
@Module({
  providers: [
    {
      provide: PLATFORM_ADAPTERS,
      inject: [APP_ENV_CONFIG],
      useFactory: (envConfig: AppEnvConfig) => createDefaultAdaptersForMode(envConfig.MODE),
    },
    AdapterFactory,
    {
      provide: MARKETING_SOURCE_FACTORY,
      useClass: DefaultMarketingSourceFactory,
    },
  ],
  exports: [PLATFORM_ADAPTERS, AdapterFactory, MARKETING_SOURCE_FACTORY],
})
export class AdaptersModule {}
