import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { AlertsService } from '../modules/alerts/alerts.service';
import { SyncService } from '../modules/sync/sync.service';

async function runSeed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const syncService = app.get(SyncService);
    const alertsService = app.get(AlertsService);
    const result = await syncService.seedFullDemoData();
    const alerts = await alertsService.detectAndUpsertAlerts();
    process.stdout.write(
      `Demo seed complete: Google runs=${result.googleRunIds.length}, Meta runs=${result.metaRunIds.length}, customers=${result.business.customers}, orders=${result.business.orders}, touchpoints=${result.business.touchpoints}, alerts=${alerts.detected}\n`,
    );
  } finally {
    await app.close();
  }
}

void runSeed();
