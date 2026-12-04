import { randomUUID } from 'crypto';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { resolveDefaultDemoEndDate } from '../adapters/mock/generator/mock-dataset';
import { AppModule } from '../app.module';
import { RequestContext } from '../common/request-id/request-context.decorator';
import { AlertsService } from '../modules/alerts/alerts.service';
import { Phase2AnalyticsService } from '../modules/analytics/phase2-analytics.service';
import { SyncService } from '../modules/sync/sync.service';
import { PrismaService } from './prisma.service';

async function runSeed(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const syncService = app.get(SyncService);
    const alertsService = app.get(AlertsService);
    const phase2Analytics = app.get(Phase2AnalyticsService);
    const prisma = app.get(PrismaService);

    const result = await syncService.seedFullDemoData();

    await prisma.marketingIntegration.upsert({
      where: { provider: 'GA4' },
      update: { status: 'HEALTHY', lastCheckedAt: new Date() },
      create: {
        provider: 'GA4',
        mode: 'DEMO',
        label: 'GlobalBrand GA4 (Demo)',
        externalPropertyId: '334455667',
        status: 'HEALTHY',
        lastCheckedAt: new Date(),
      },
    });
    await prisma.marketingIntegration.upsert({
      where: { provider: 'GSC' },
      update: { status: 'HEALTHY', lastCheckedAt: new Date() },
      create: {
        provider: 'GSC',
        mode: 'DEMO',
        label: 'GlobalBrand Search Console (Demo)',
        externalPropertyId: 'https://www.globalbrand.com.bd/',
        status: 'HEALTHY',
        lastCheckedAt: new Date(),
      },
    });

    const to = resolveDefaultDemoEndDate();
    const fromDate = new Date(`${to}T00:00:00.000Z`);
    fromDate.setUTCDate(fromDate.getUTCDate() - 89);
    const from = fromDate.toISOString().slice(0, 10);
    const ctx: RequestContext = {
      requestId: randomUUID(),
      actor: 'seed-demo',
      actorUserId: null,
    };

    const ga4 = await phase2Analytics.syncFullFromGa4({ from, to }, ctx);
    const gsc = await phase2Analytics.syncSeoFromGsc({ from, to }, ctx);
    const alerts = await alertsService.detectAndUpsertAlerts();

    process.stdout.write(
      `Demo seed complete: Google runs=${result.googleRunIds.length}, Meta runs=${result.metaRunIds.length}, customers=${result.business.customers}, orders=${result.business.orders}, touchpoints=${result.business.touchpoints}, ga4Traffic=${ga4.trafficRowsUpserted}, ga4Landing=${ga4.landingPageRowsUpserted}, ga4Funnel=${ga4.funnelRowsUpserted}, gscKeywords=${gsc.rowsUpserted}, alerts=${alerts.detected}\n`,
    );
  } finally {
    await app.close();
  }
}

void runSeed();
