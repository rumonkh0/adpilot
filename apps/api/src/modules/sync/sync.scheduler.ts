import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { SyncRepository } from './sync.repository';
import { SyncService } from './sync.service';

@Injectable()
export class SyncScheduler {
  private readonly logger = new Logger(SyncScheduler.name);

  constructor(
    private readonly syncRepo: SyncRepository,
    private readonly syncService: SyncService,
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
}
