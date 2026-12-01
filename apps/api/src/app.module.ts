import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ApiTokenGuard } from './common/auth/api-token.guard';
import { APP_ENV_CONFIG, validateEnvConfig } from './common/config/env.config';
import { HealthModule } from './modules/health/health.module';
import { PrismaModule } from './prisma/prisma.module';

@Global()
@Module({
  imports: [PrismaModule, HealthModule],
  providers: [
    {
      provide: APP_ENV_CONFIG,
      useFactory: () => validateEnvConfig(process.env),
    },
    {
      provide: APP_GUARD,
      useClass: ApiTokenGuard,
    },
  ],
  exports: [APP_ENV_CONFIG],
})
export class AppModule {}
