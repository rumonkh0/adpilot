import { Connection } from '@prisma/client';
import { AdapterFactory } from '../../adapters/adapter.factory';
import { PlatformAdapter } from '../../adapters/platform-adapter.interface';
import { validateEnvConfig } from '../../common/config/env.config';
import { ConnectionAdapterResolver } from '../connections/connection-adapter.resolver';
import { AccountEntityIdMaps, SyncRepository } from './sync.repository';
import { SyncService } from './sync.service';

describe('SyncService multi-level & multi-breakdown orchestration', () => {
  it('requests all supported metric levels and breakdown types for GOOGLE and META', async () => {
    const fetchMetrics = jest.fn().mockResolvedValue([]);
    const fetchBreakdown = jest.fn().mockResolvedValue([]);
    const adapterStub = {
      fetchMetrics,
      fetchBreakdown,
    } as unknown as PlatformAdapter;

    const googleConn = {
      id: 'conn-g',
      platform: 'GOOGLE',
      mode: 'LIVE',
    } as unknown as Connection;
    const metaConn = {
      id: 'conn-m',
      platform: 'META',
      mode: 'LIVE',
    } as unknown as Connection;

    const syncRepo = {
      findConnectionById: jest.fn(async (id: string) => (id === 'conn-g' ? googleConn : metaConn)),
      startSyncRun: jest.fn().mockResolvedValue({ id: 'run-1' }),
      findAccountsByConnection: jest
        .fn()
        .mockResolvedValue([{ id: 'acc-1', externalId: 'ext-1' }]),
      loadEntityIdMaps: jest.fn().mockResolvedValue({} as AccountEntityIdMaps),
      bulkUpsertMetricsDaily: jest.fn().mockResolvedValue(0),
      bulkUpsertMetricsBreakdown: jest.fn().mockResolvedValue(0),
      advanceSyncCursor: jest.fn().mockResolvedValue(undefined),
      finishSyncRun: jest.fn().mockResolvedValue(undefined),
    } as unknown as SyncRepository;

    const adapterResolver = {
      forConnection: jest.fn().mockReturnValue(adapterStub),
    } as unknown as ConnectionAdapterResolver;

    const svc = new SyncService(
      syncRepo,
      {} as AdapterFactory,
      adapterResolver,
      validateEnvConfig({}),
    );

    await svc.runSync({
      connectionId: 'conn-g',
      jobs: ['METRICS_DAILY', 'BREAKDOWNS'],
      from: '2026-11-28',
      to: '2026-11-28',
    });

    expect(fetchMetrics.mock.calls.map((c) => (c[0] as { level: string }).level)).toEqual([
      'CAMPAIGN',
      'AD_GROUP',
      'AD',
      'KEYWORD',
    ]);
    expect(
      fetchBreakdown.mock.calls.map((c) => (c[0] as { breakdownType: string }).breakdownType),
    ).toEqual([
      'DEVICE',
      'NETWORK',
      'COUNTRY',
      'REGION',
      'HOUR_OF_DAY',
      'DAY_OF_WEEK',
      'HOUR_X_DAY',
    ]);

    fetchMetrics.mockClear();
    fetchBreakdown.mockClear();

    await svc.runSync({
      connectionId: 'conn-m',
      jobs: ['METRICS_DAILY', 'BREAKDOWNS'],
      from: '2026-11-28',
      to: '2026-11-28',
    });

    expect(fetchMetrics.mock.calls.map((c) => (c[0] as { level: string }).level)).toEqual([
      'CAMPAIGN',
      'AD_GROUP',
      'AD',
    ]);
    expect(
      fetchBreakdown.mock.calls.map((c) => (c[0] as { breakdownType: string }).breakdownType),
    ).toEqual([
      'DEVICE',
      'PLACEMENT',
      'AGE_GENDER',
      'COUNTRY',
      'REGION',
      'HOUR_OF_DAY',
      'DAY_OF_WEEK',
      'HOUR_X_DAY',
    ]);

    jest.mocked(syncRepo.startSyncRun).mockClear();
    await expect(svc.runSync({
      connectionId: 'conn-g',
      jobs: ['METRICS_DAILY'],
      from: '2099-01-01',
    })).rejects.toThrow('The sync start date must be on or before the end date.');
    expect(syncRepo.startSyncRun).not.toHaveBeenCalled();
  });
});
