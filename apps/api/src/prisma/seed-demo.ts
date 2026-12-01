import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { SyncService } from '../modules/sync/sync.service';

async function runSeed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const syncService = app.get(SyncService);
    const result = await syncService.seedFullDemoData();
    process.stdout.write(
      `Demo seed complete: Google runs=${result.googleRunIds.length}, Meta runs=${result.metaRunIds.length}, customers=${result.business.customers}, orders=${result.business.orders}, touchpoints=${result.business.touchpoints}\n`,
    );
  } finally {
    await app.close();
  }
}

void runSeed();
