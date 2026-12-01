import { Global, Module } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../common/config/env.config';
import { AdapterFactory, createDefaultAdaptersForMode } from './adapter.factory';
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
  ],
  exports: [PLATFORM_ADAPTERS, AdapterFactory],
})
export class AdaptersModule {}
