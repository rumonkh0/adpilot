import { randomUUID } from 'crypto';
import { SyncJobType } from '@adpilot/shared';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { getIncrementalSyncJobs, supportsSyncJob } from '../../adapters/platform-capabilities';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateInTz } from '../../common/dates/date.utils';
import { AlertsService } from '../alerts/alerts.service';
import { Phase2AnalyticsService } from '../analytics/phase2-analytics.service';
import { SyncRepository } from './sync.repository';
import { SyncService } from './sync.service';

@Injectable()
export class SyncScheduler {
  private readonly logger = new Logger(SyncScheduler.name);
  private isPhase2Running = false;
  private isAttributionRefreshRunning = false;

  constructor(
    private readonly syncRepo: SyncRepository,
    private readonly syncService: SyncService,
    private readonly phase2Service: Phase2AnalyticsService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
    @Optional() private readonly alertsService?: AlertsService,
  ) {}

  private isDisabledInTests(): boolean {
    return process.env['NODE_ENV'] === 'test' || process.env['JEST_WORKER_ID'] !== undefined;
  }

  private async runAlertDetectionSafely(): Promise<void> {
    if (!this.alertsService) return;
    try {
      await this.alertsService.detectAndUpsertAlerts();
    } catch (err) {
      this.logger.warn(
        `Scheduled alert detection failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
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
  async scheduledIncrementalMetricsSync(forceInTest = false): Promise<void> {
    if (!forceInTest && this.isDisabledInTests()) return;
    const connections = await this.syncRepo.listConnections();
    for (const conn of connections) {
      if (conn.status === 'FAILED' || conn.status === 'EXPIRED') continue;
      const jobs = getIncrementalSyncJobs(conn.platform);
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
    await this.runAlertDetectionSafely();
  }

  /**
   * Nightly 28-day rolling attribution refresh (02:00 Asia/Dhaka) to capture
   * late Meta/Google view/click conversions beyond the 7-day incremental lookback.
   */
  @Cron('0 2 * * *', { timeZone: 'Asia/Dhaka' })
  async scheduledNightlyAttributionRefresh(forceInTest = false): Promise<void> {
    if (!forceInTest && this.isDisabledInTests()) return;
    if (this.isAttributionRefreshRunning) return;

    this.isAttributionRefreshRunning = true;
    try {
      const connections = await this.syncRepo.listConnections();
      const refreshDays = this.envConfig.SYNC_ATTRIBUTION_REFRESH_DAYS;

      for (const conn of connections) {
        if (conn.status === 'FAILED' || conn.status === 'EXPIRED') continue;
        const to = this.syncService.getDefaultEndDate(conn);
        const from = addDaysUtc(to, -(refreshDays - 1));
        const jobs: SyncJobType[] = supportsSyncJob(conn.platform, 'SEARCH_TERMS')
          ? ['METRICS_DAILY', 'SEARCH_TERMS']
          : ['METRICS_DAILY'];

        try {
          await this.syncService.runSync({
            connectionId: conn.id,
            jobs,
            from,
            to,
          });
        } catch (err) {
          this.logger.warn(
            `Nightly attribution refresh failed for connection ${conn.id}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      await this.runAlertDetectionSafely();
    } finally {
      this.isAttributionRefreshRunning = false;
    }
  }

  @Cron(CronExpression.EVERY_6_HOURS)
  async scheduledPhase2Ga4AndGscSync(forceInTest = false): Promise<void> {
    if (!forceInTest && this.isDisabledInTests()) return;
    if (this.envConfig.ENABLE_PHASE2_CRON === 'false') return;
    if (this.isPhase2Running) return;

    this.isPhase2Running = true;
    try {
      const yesterday = addDaysUtc(
        formatIsoDateInTz(new Date(), this.envConfig.WORKSPACE_TIMEZONE),
        -1,
      );
      const ga4From = addDaysUtc(yesterday, -2); // 3-day rolling lookback
      const gscFrom = addDaysUtc(yesterday, -4); // 5-day rolling lookback for Search Console lag

      if (await this.phase2Service.canAutoSyncGa4()) {
        try {
          await this.phase2Service.syncFullFromGa4(
            { from: ga4From, to: yesterday },
            { requestId: randomUUID(), actor: 'system:scheduler' },
          );
        } catch (err) {
          this.logger.warn(
            `Scheduled GA4 sync failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      if (await this.phase2Service.canAutoSyncGsc()) {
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
