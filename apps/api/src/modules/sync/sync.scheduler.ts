import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateUtc } from '../../common/dates/date.utils';
import { Phase2AnalyticsService } from '../analytics/phase2-analytics.service';
import { SyncRepository } from './sync.repository';
import { SyncService } from './sync.service';

@Injectable()
export class SyncScheduler {
  private readonly logger = new Logger(SyncScheduler.name);
  private isPhase2Running = false;

  constructor(
    private readonly syncRepo: SyncRepository,
    private readonly syncService: SyncService,
    private readonly phase2Service: Phase2AnalyticsService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  private isDisabledInTests(): boolean {
    return process.env['NODE_ENV'] === 'test' || process.env['JEST_WORKER_ID'] !== undefined;
  }

  @Cron(CronExpression.EVERY_6_HOURS)
  async scheduledStructureSync(): Promise<void> {
    if (this.isDisabledInTests()) return;
    const connections = await this.syncRepo.listConnections();
    for (const conn of connections) {
      if (conn.status === 'FAILED' || conn.status === 'EXPIRED') continue;
      try {
        await this.syncService.runSync({
          connectionId: conn.id,
          jobs: ['ACCOUNTS', 'STRUCTURE'],
        });
      } catch (err) {
        this.logger.warn(
          `Scheduled structure sync skipped/failed for connection ${conn.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  @Cron(CronExpression.EVERY_HOUR)
  async scheduledIncrementalMetricsSync(): Promise<void> {
    if (this.isDisabledInTests()) return;
    const connections = await this.syncRepo.listConnections();
    for (const conn of connections) {
      if (conn.status === 'FAILED' || conn.status === 'EXPIRED') continue;
      const jobs =
        conn.platform === 'GOOGLE'
          ? (['METRICS_DAILY', 'BREAKDOWNS', 'SEARCH_TERMS', 'QUALITY'] as const)
          : (['METRICS_DAILY', 'BREAKDOWNS', 'QUALITY'] as const);
      try {
        await this.syncService.runSync({
          connectionId: conn.id,
          jobs: [...jobs],
        });
      } catch (err) {
        this.logger.warn(
          `Scheduled incremental sync skipped/failed for connection ${conn.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  @Cron(CronExpression.EVERY_6_HOURS)
  async scheduledPhase2Ga4AndGscSync(forceInTest = false): Promise<void> {
    if (!forceInTest && this.isDisabledInTests()) return;
    if (this.envConfig.ENABLE_PHASE2_CRON === 'false') return;
    if (this.isPhase2Running) return;

    this.isPhase2Running = true;
    try {
      const yesterday = addDaysUtc(formatIsoDateUtc(new Date()), -1);
      const ga4From = addDaysUtc(yesterday, -2); // 3-day rolling lookback
      const gscFrom = addDaysUtc(yesterday, -4); // 5-day rolling lookback for Search Console lag

      if (this.phase2Service.canAutoSyncGa4()) {
        try {
          await this.phase2Service.syncFunnelFromGa4(
            { from: ga4From, to: yesterday },
            { requestId: randomUUID(), actor: 'system:scheduler' },
          );
        } catch (err) {
          this.logger.warn(
            `Scheduled GA4 funnel sync failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      if (this.phase2Service.canAutoSyncGsc()) {
        try {
          await this.phase2Service.syncSeoFromGsc(
            { from: gscFrom, to: yesterday },
            { requestId: randomUUID(), actor: 'system:scheduler' },
          );
        } catch (err) {
          this.logger.warn(
            `Scheduled GSC SEO sync failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    } finally {
      this.isPhase2Running = false;
    }
  }
}
