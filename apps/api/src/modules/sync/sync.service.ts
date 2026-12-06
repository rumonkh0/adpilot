import {
  parseMicros,
  RunSyncRequest,
  RunSyncResponse,
  SyncCursorItem,
  SyncCursorsResponse,
  SyncJobType,
  SyncRunItem,
  SyncRunsQuery,
  SyncRunsResponse,
} from '@adpilot/shared';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Connection, SyncCursor, SyncRun } from '@prisma/client';
import { AdapterFactory } from '../../adapters/adapter.factory';
import {
  getDefaultSyncJobs,
  getSupportedBreakdownTypes,
  getSupportedMetricLevels,
  supportsSyncJob,
} from '../../adapters/platform-capabilities';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import {
  addDaysUtc,
  formatIsoDateInTz,
  formatIsoDateUtc,
  splitDateChunks,
} from '../../common/dates/date.utils';
import { InvalidStateError, NotFoundError, NotSupportedError, ValidationError } from '../../common/errors/adpilot.error';
import { MetricRow } from '../../domain';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { AccountEntityIdMaps, resolveMetricEntityId, SyncRepository } from './sync.repository';

const DATE_RANGED_JOBS = new Set<SyncJobType>(['METRICS_DAILY', 'BREAKDOWNS', 'SEARCH_TERMS']);
const BACKFILL_CHUNK_DAYS = 14;

function mapSyncRun(run: SyncRun): SyncRunItem {
  return {
    id: run.id,
    connectionId: run.connectionId,
    platform: run.platform,
    job: run.job,
    status: run.status,
    dateFrom: run.dateFrom ? formatIsoDateUtc(run.dateFrom) : null,
    dateTo: run.dateTo ? formatIsoDateUtc(run.dateTo) : null,
    rowsUpserted: run.rowsUpserted,
    attempts: run.attempts,
    durationMs: run.durationMs,
    error: run.error,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
  };
}

function mapSyncCursor(cursor: SyncCursor): SyncCursorItem {
  return {
    connectionId: cursor.connectionId,
    job: cursor.job,
    lastSuccessfulDate: formatIsoDateUtc(cursor.lastSuccessfulDate),
    updatedAt: cursor.updatedAt.toISOString(),
  };
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private readonly syncRepo: SyncRepository,
    private readonly adapterFactory: AdapterFactory,
    private readonly adapterResolver: ConnectionAdapterResolver,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  async ensureDemoEnvironment(): Promise<{
    googleConnection: Connection;
    metaConnection: Connection;
  }> {
    const [googleConnection, metaConnection] = await Promise.all([
      this.syncRepo.ensureDemoConnection('GOOGLE', 'Demo Google Ads'),
      this.syncRepo.ensureDemoConnection('META', 'Demo Meta Ads'),
    ]);

    await this.syncRepo.ensureGlobalGuardrailPolicy(
      parseMicros(this.envConfig.GUARDRAIL_MAX_DAILY_BUDGET_MICROS),
      this.envConfig.GUARDRAIL_MAX_CHANGE_PCT,
    );

    return { googleConnection, metaConnection };
  }

  getDefaultEndDate(connection: Connection): string {
    if (connection.mode === 'DEMO') {
      return this.adapterFactory.getMockDataset().endDate;
    }
    return addDaysUtc(formatIsoDateInTz(new Date(), this.envConfig.WORKSPACE_TIMEZONE), -1);
  }

  private async resolveDateRange(
    connection: Connection,
    job: SyncJobType,
    explicitFrom?: string,
    explicitTo?: string,
  ): Promise<{ from: string; to: string; priorCursorDate: string | null }> {
    const defaultTo = this.getDefaultEndDate(connection);
    const to = explicitTo ?? defaultTo;
    if (explicitFrom && explicitFrom > to) {
      throw new ValidationError('The sync start date must be on or before the end date.');
    }
    const cursor =
      typeof this.syncRepo.getSyncCursor === 'function'
        ? await this.syncRepo.getSyncCursor(connection.id, job)
        : null;
    const priorCursorDate = cursor ? formatIsoDateUtc(cursor.lastSuccessfulDate) : null;

    if (explicitFrom) {
      return { from: explicitFrom, to, priorCursorDate };
    }

    if (priorCursorDate) {
      const from = addDaysUtc(priorCursorDate, -this.envConfig.SYNC_INCREMENTAL_LOOKBACK_DAYS);
      return { from: from <= to ? from : to, to, priorCursorDate };
    }

    // Initial backfill window: 365 days ending at `to`
    const from = addDaysUtc(to, -364);
    return { from, to, priorCursorDate: null };
  }

  async runSync(request: RunSyncRequest): Promise<RunSyncResponse> {
    const connection = await this.syncRepo.findConnectionById(request.connectionId);
    if (!connection) {
      throw new NotFoundError(`Connection ${request.connectionId} was not found.`);
    }

    const jobs: readonly SyncJobType[] =
      request.jobs ?? getDefaultSyncJobs(connection.platform);

    // Reject explicit unsupported platform job requests before creating runs
    if (request.jobs) {
      const unsupportedJob = jobs.find((job) => !supportsSyncJob(connection.platform, job));
      if (unsupportedJob) {
        throw new NotSupportedError(
          `${unsupportedJob} sync is not supported on platform ${connection.platform}.`,
          {
            platform: connection.platform,
            job: unsupportedJob,
          },
        );
      }
    }

    const runIds: string[] = [];
    let firstError: unknown;

    for (const job of jobs) {
      try {
        const runId = await this.executeSingleJob(connection, job, request.from, request.to);
        runIds.push(runId);
      } catch (err) {
        if (firstError === undefined) {
          firstError = err;
        }
        this.logger.warn(
          `Sync job ${job} failed for connection ${connection.id}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    if (firstError !== undefined) {
      throw firstError;
    }

    return { runIds };
  }

  private async executeSingleJob(
    connection: Connection,
    job: SyncJobType,
    explicitFrom?: string,
    explicitTo?: string,
  ): Promise<string> {
    const isDateRanged = DATE_RANGED_JOBS.has(job);
    const dateRange = isDateRanged
      ? await this.resolveDateRange(connection, job, explicitFrom, explicitTo)
      : null;

    const run = await this.syncRepo.startSyncRun({
      connectionId: connection.id,
      platform: connection.platform,
      job,
      dateFrom: dateRange?.from ?? null,
      dateTo: dateRange?.to ?? null,
    });

    const startMs = Date.now();
    let totalRowsUpserted = 0;
    let chunksSucceeded = 0;

    try {
      const adapter = this.adapterResolver.forConnection(connection, run.id);

      if (job === 'ACCOUNTS') {
        const accounts = await adapter.listAccounts();
        const saved = await this.syncRepo.upsertAccounts(connection.id, accounts);
        totalRowsUpserted = saved.length;
      } else if (job === 'STRUCTURE') {
        let accounts = await this.syncRepo.findAccountsByConnection(connection.id);
        if (accounts.length === 0) {
          const fetched = await adapter.listAccounts();
          accounts = await this.syncRepo.upsertAccounts(connection.id, fetched);
        }
        for (const acc of accounts) {
          const structure = await adapter.listStructure(acc.externalId);
          const result = await this.syncRepo.upsertAccountStructure(acc.id, structure);
          totalRowsUpserted += result.rowsUpserted;
        }
      } else if (job === 'QUALITY') {
        const accounts = await this.syncRepo.findAccountsByConnection(connection.id);
        for (const acc of accounts) {
          const maps = await this.syncRepo.loadEntityIdMaps(acc);
          const qualityRows = await adapter.fetchQuality({ accountExternalId: acc.externalId });
          totalRowsUpserted += await this.syncRepo.bulkUpdateQuality(maps, qualityRows);
        }
      } else if (dateRange) {
        const accounts = await this.syncRepo.findAccountsByConnection(connection.id);
        if (accounts.length === 0) {
          throw new InvalidStateError('No ad accounts are synced for this connection. Run account and structure sync first.');
        }
        const structureRefreshed = new Set<string>();
        let unresolvedRows = 0;
        const ensureMetricStructure = async (
          account: (typeof accounts)[number],
          maps: AccountEntityIdMaps,
          rows: ReadonlyArray<Pick<MetricRow, 'entityType' | 'entityExternalId'>>,
        ): Promise<AccountEntityIdMaps> => {
          if (!rows.some((row) => !resolveMetricEntityId(maps, row))) return maps;
          if (!structureRefreshed.has(account.id)) {
            structureRefreshed.add(account.id);
            const structure = await adapter.listStructure(account.externalId);
            maps = (await this.syncRepo.upsertAccountStructure(account.id, structure)).maps;
          }
          unresolvedRows += rows.filter((row) => !resolveMetricEntityId(maps, row)).length;
          return maps;
        };
        const chunks = splitDateChunks(dateRange.from, dateRange.to, BACKFILL_CHUNK_DAYS);

        for (const chunk of chunks) {
          for (const acc of accounts) {
            let maps = await this.syncRepo.loadEntityIdMaps(acc);

            if (job === 'METRICS_DAILY') {
              const levels = getSupportedMetricLevels(connection.platform);
              for (const level of levels) {
                const rows = await adapter.fetchMetrics({
                  accountExternalId: acc.externalId,
                  from: chunk.from,
                  to: chunk.to,
                  level,
                });
                maps = await ensureMetricStructure(acc, maps, rows);
                totalRowsUpserted += await this.syncRepo.bulkUpsertMetricsDaily(maps, rows);
              }
            } else if (job === 'BREAKDOWNS') {
              const breakdownTypes = getSupportedBreakdownTypes(connection.platform);
              let firstBreakdownError: unknown;
              for (const breakdownType of breakdownTypes) {
                try {
                  const rows = await adapter.fetchBreakdown({
                    accountExternalId: acc.externalId,
                    from: chunk.from,
                    to: chunk.to,
                    breakdownType,
                  });
                  maps = await ensureMetricStructure(acc, maps, rows);
                  totalRowsUpserted += await this.syncRepo.bulkUpsertMetricsBreakdown(maps, rows);
                } catch (err) {
                  if (firstBreakdownError === undefined) {
                    firstBreakdownError = err;
                  }
                  this.logger.warn(
                    `Breakdown ${breakdownType} failed for account ${acc.externalId}: ${err instanceof Error ? err.message : String(err)}`,
                  );
                }
              }
              if (firstBreakdownError !== undefined) {
                throw firstBreakdownError;
              }
            } else if (job === 'SEARCH_TERMS') {
              const searchTerms = await adapter.fetchSearchTerms({
                accountExternalId: acc.externalId,
                from: chunk.from,
                to: chunk.to,
              });
              const missingTermParents = searchTerms.some(
                (r) => !maps.campaigns.has(r.campaignExternalId) || !maps.adGroups.has(r.adGroupExternalId),
              );
              if (missingTermParents && !structureRefreshed.has(acc.id)) {
                structureRefreshed.add(acc.id);
                const structure = await adapter.listStructure(acc.externalId);
                maps = (await this.syncRepo.upsertAccountStructure(acc.id, structure)).maps;
              }
              unresolvedRows += searchTerms.filter(
                (r) => !maps.campaigns.has(r.campaignExternalId) || !maps.adGroups.has(r.adGroupExternalId),
              ).length;
              totalRowsUpserted += await this.syncRepo.bulkUpsertSearchTerms(maps, searchTerms);

              const auctionInsights = await adapter.fetchAuctionInsights({
                accountExternalId: acc.externalId,
                from: chunk.from,
                to: chunk.to,
              });
              const missingAuctionParents = auctionInsights.some(
                (r) => !maps.campaigns.has(r.campaignExternalId),
              );
              if (missingAuctionParents && !structureRefreshed.has(acc.id)) {
                structureRefreshed.add(acc.id);
                const structure = await adapter.listStructure(acc.externalId);
                maps = (await this.syncRepo.upsertAccountStructure(acc.id, structure)).maps;
              }
              unresolvedRows += auctionInsights.filter(
                (r) => !maps.campaigns.has(r.campaignExternalId),
              ).length;
              totalRowsUpserted += await this.syncRepo.bulkUpsertAuctionInsights(
                maps,
                auctionInsights,
              );
            }
          }
          chunksSucceeded += 1;
        }

        if (unresolvedRows > 0) {
          throw new InvalidStateError(
            `${unresolvedRows} metric rows could not be matched to local advertising entities. The sync cursor was kept.`,
            { unresolvedRows },
          );
        }
        const isContiguousWithCursor =
          !dateRange.priorCursorDate ||
          dateRange.from <= addDaysUtc(dateRange.priorCursorDate, 1);
        if (isContiguousWithCursor) {
          await this.syncRepo.advanceSyncCursor(connection.id, job, dateRange.to);
        }
      }

      await this.syncRepo.finishSyncRun({
        runId: run.id,
        status: 'SUCCESS',
        rowsUpserted: totalRowsUpserted,
        durationMs: Date.now() - startMs,
      });

      return run.id;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const status = totalRowsUpserted > 0 || chunksSucceeded > 0 ? 'PARTIAL' : 'FAILED';
      await this.syncRepo.finishSyncRun({
        runId: run.id,
        status,
        rowsUpserted: totalRowsUpserted,
        durationMs: Date.now() - startMs,
        error: errorMessage,
      });
      throw err;
    }
  }

  async syncDemoBusinessData(): Promise<{
    customers: number;
    orders: number;
    touchpoints: number;
    annotations: number;
  }> {
    const dataset = this.adapterFactory.getMockDataset();
    return this.syncRepo.bulkUpsertBusinessData(
      dataset.customers,
      dataset.orders,
      dataset.annotations,
      dataset.products,
    );
  }

  async seedFullDemoData(): Promise<{
    googleRunIds: string[];
    metaRunIds: string[];
    business: { customers: number; orders: number; touchpoints: number; annotations: number };
  }> {
    const { googleConnection, metaConnection } = await this.ensureDemoEnvironment();
    const googleRes = await this.runSync({ connectionId: googleConnection.id });
    const metaRes = await this.runSync({ connectionId: metaConnection.id });
    const business = await this.syncDemoBusinessData();

    return {
      googleRunIds: googleRes.runIds,
      metaRunIds: metaRes.runIds,
      business,
    };
  }

  async listSyncRuns(query: SyncRunsQuery): Promise<SyncRunsResponse> {
    const { items, nextCursor } = await this.syncRepo.listSyncRuns(query);
    return {
      data: items.map(mapSyncRun),
      nextCursor,
    };
  }

  async listSyncCursors(connectionId?: string): Promise<SyncCursorsResponse> {
    const cursors = await this.syncRepo.listSyncCursors(connectionId);
    return {
      data: cursors.map(mapSyncCursor),
    };
  }
}
