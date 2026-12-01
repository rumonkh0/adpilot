import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { APP_ENV_CONFIG, AppEnvConfig } from '../common/config/env.config';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(APP_ENV_CONFIG) envConfig: AppEnvConfig) {
    super({
      datasources: {
        db: {
          url: envConfig.DATABASE_URL,
        },
      },
    });
  }

  async onModuleInit(): Promise<void> {
    if (process.env['SKIP_PRISMA_AUTO_CONNECT'] === 'true') {
      return;
    }
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
