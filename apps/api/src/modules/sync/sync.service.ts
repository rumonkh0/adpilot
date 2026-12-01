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
import { Inject, Injectable } from '@nestjs/common';
import { Connection, SyncCursor, SyncRun } from '@prisma/client';
import { AdapterFactory } from '../../adapters/adapter.factory';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateUtc, splitDateChunks } from '../../common/dates/date.utils';
import { NotFoundError, NotSupportedError } from '../../common/errors/adpilot.error';
import { ConnectionsService } from '../connections/connections.service';
import { SyncRepository } from './sync.repository';

const DEFAULT_GOOGLE_JOBS: readonly SyncJobType[] = [
  'ACCOUNTS',
  'STRUCTURE',
  'METRICS_DAILY',
  'BREAKDOWNS',
  'SEARCH_TERMS',
  'QUALITY',
];

const DEFAULT_META_JOBS: readonly SyncJobType[] = [
  'ACCOUNTS',
  'STRUCTURE',
  'METRICS_DAILY',
  'BREAKDOWNS',
  'QUALITY',
];

const DATE_RANGED_JOBS = new Set<SyncJobType>(['METRICS_DAILY', 'BREAKDOWNS', 'SEARCH_TERMS']);
const BACKFILL_CHUNK_DAYS = 14;
const INCREMENTAL_LOOKBACK_DAYS = 3;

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
  constructor(
    private readonly syncRepo: SyncRepository,
    private readonly adapterFactory: AdapterFactory,
    private readonly connectionsService: ConnectionsService,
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

  private getDefaultEndDate(connection: Connection): string {
    if (connection.mode === 'DEMO') {
      return this.adapterFactory.getMockDataset().endDate;
    }
    return addDaysUtc(formatIsoDateUtc(new Date()), -1);
  }

  private async resolveDateRange(
    connection: Connection,
    job: SyncJobType,
    explicitFrom?: string,
    explicitTo?: string,
  ): Promise<{ from: string; to: string }> {
    const defaultTo = this.getDefaultEndDate(connection);
    const to = explicitTo ?? defaultTo;

    if (explicitFrom) {
      return { from: explicitFrom, to };
    }

    const cursor = await this.syncRepo.getSyncCursor(connection.id, job);
    if (cursor) {
      const cursorDate = formatIsoDateUtc(cursor.lastSuccessfulDate);
      const from = addDaysUtc(cursorDate, -INCREMENTAL_LOOKBACK_DAYS);
      return { from: from <= to ? from : to, to };
    }

    // Initial backfill window: 365 days ending at `to`
    const from = addDaysUtc(to, -364);
    return { from, to };
  }

  async runSync(request: RunSyncRequest): Promise<RunSyncResponse> {
    const connection = await this.syncRepo.findConnectionById(request.connectionId);
    if (!connection) {
      throw new NotFoundError(`Connection ${request.connectionId} was not found.`);
    }

    const jobs: readonly SyncJobType[] =
      request.jobs ??
      (connection.platform === 'GOOGLE' ? DEFAULT_GOOGLE_JOBS : DEFAULT_META_JOBS);

    // Reject explicit unsupported platform job requests before creating runs
    if (request.jobs && connection.platform === 'META' && jobs.includes('SEARCH_TERMS')) {
      throw new NotSupportedError('SEARCH_TERMS sync is not supported on platform META.', {
        platform: 'META',
        job: 'SEARCH_TERMS',
      });
    }

    const runIds: string[] = [];

    for (const job of jobs) {
      const runId = await this.executeSingleJob(connection, job, request.from, request.to);
      runIds.push(runId);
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
      const creds = this.connectionsService.resolveCredentials(connection);
      const adapter = this.adapterFactory.getAdapter(connection.platform, connection.mode, creds);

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
        const chunks = splitDateChunks(dateRange.from, dateRange.to, BACKFILL_CHUNK_DAYS);

        for (const chunk of chunks) {
          for (const acc of accounts) {
            const maps = await this.syncRepo.loadEntityIdMaps(acc);

            if (job === 'METRICS_DAILY') {
              const rows = await adapter.fetchMetrics({
                accountExternalId: acc.externalId,
                from: chunk.from,
                to: chunk.to,
              });
              totalRowsUpserted += await this.syncRepo.bulkUpsertMetricsDaily(maps, rows);
            } else if (job === 'BREAKDOWNS') {
              const rows = await adapter.fetchBreakdown({
                accountExternalId: acc.externalId,
                from: chunk.from,
                to: chunk.to,
              });
              totalRowsUpserted += await this.syncRepo.bulkUpsertMetricsBreakdown(maps, rows);
            } else if (job === 'SEARCH_TERMS') {
              const searchTerms = await adapter.fetchSearchTerms({
                accountExternalId: acc.externalId,
                from: chunk.from,
                to: chunk.to,
              });
              totalRowsUpserted += await this.syncRepo.bulkUpsertSearchTerms(maps, searchTerms);

              const auctionInsights = await adapter.fetchAuctionInsights({
                accountExternalId: acc.externalId,
                from: chunk.from,
                to: chunk.to,
              });
              totalRowsUpserted += await this.syncRepo.bulkUpsertAuctionInsights(
                maps,
                auctionInsights,
              );
            }
          }
          chunksSucceeded += 1;
        }

        // Advance cursor only after all chunks succeed (never past a failed window)
        await this.syncRepo.advanceSyncCursor(connection.id, job, dateRange.to);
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
      const status = chunksSucceeded > 0 ? 'PARTIAL' : 'FAILED';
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
