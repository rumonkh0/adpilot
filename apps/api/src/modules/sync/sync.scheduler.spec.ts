import { Connection } from '@prisma/client';
import { validateEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateInTz } from '../../common/dates/date.utils';
import { AlertsService } from '../alerts/alerts.service';
import { Phase2AnalyticsService } from '../analytics/phase2-analytics.service';
import { SyncRepository } from './sync.repository';
import { SyncScheduler } from './sync.scheduler';
import { SyncService } from './sync.service';

describe('SyncScheduler (GA4 & GSC Phase 2 Cron + Attribution Refresh + Alerts)', () => {
  const yesterday = addDaysUtc(formatIsoDateInTz(new Date(), 'Asia/Dhaka'), -1);
  const expectedGa4From = addDaysUtc(yesterday, -2);
  const expectedGscFrom = addDaysUtc(yesterday, -4);

  it('runs GA4 (3-day lookback) and GSC (5-day lookback) sync when configured', async () => {
    const syncFullFromGa4 = jest.fn().mockResolvedValue({
      source: 'DEMO_GENERATOR',
      propertyId: '334455667',
      trafficRowsUpserted: 12,
      landingPageRowsUpserted: 8,
      funnelRowsUpserted: 5,
    });
    const syncSeoFromGsc = jest.fn().mockResolvedValue({ source: 'DEMO_GENERATOR', rowsUpserted: 8 });
    const phase2Mock = {
      canAutoSyncGa4: async () => true,
      canAutoSyncGsc: async () => true,
      syncFullFromGa4,
      syncSeoFromGsc,
    } as unknown as Phase2AnalyticsService;

    const scheduler = new SyncScheduler(
      {} as SyncRepository,
      {} as SyncService,
      phase2Mock,
      validateEnvConfig({ ENABLE_PHASE2_CRON: 'true' }),
    );

    await scheduler.scheduledPhase2Ga4AndGscSync(true);

    expect(syncFullFromGa4).toHaveBeenCalledWith(
      { from: expectedGa4From, to: yesterday },
      expect.objectContaining({ actor: 'system:scheduler' }),
    );
    expect(syncSeoFromGsc).toHaveBeenCalledWith(
      { from: expectedGscFrom, to: yesterday },
      expect.objectContaining({ actor: 'system:scheduler' }),
    );
  });

  it('skips unconfigured GA4/GSC in live mode and isolates errors across jobs', async () => {
    const syncFullFromGa4 = jest.fn().mockRejectedValue(new Error('GA4 temporary 503'));
    const syncSeoFromGsc = jest.fn().mockResolvedValue({ source: 'GSC_API', rowsUpserted: 12 });
    const phase2Mock = {
      canAutoSyncGa4: async () => true,
      canAutoSyncGsc: async () => true,
      syncFullFromGa4,
      syncSeoFromGsc,
    } as unknown as Phase2AnalyticsService;

    const scheduler = new SyncScheduler(
      {} as SyncRepository,
      {} as SyncService,
      phase2Mock,
      validateEnvConfig({ ENABLE_PHASE2_CRON: 'true' }),
    );

    await expect(scheduler.scheduledPhase2Ga4AndGscSync(true)).resolves.toBeUndefined();
    expect(syncFullFromGa4).toHaveBeenCalledTimes(1);
    expect(syncSeoFromGsc).toHaveBeenCalledTimes(1);

    // Disabled via toggle or missing credentials
    const skippedPhase2 = {
      canAutoSyncGa4: async () => false,
      canAutoSyncGsc: async () => false,
      syncFullFromGa4: jest.fn(),
      syncSeoFromGsc: jest.fn(),
    } as unknown as Phase2AnalyticsService;

    const disabledScheduler = new SyncScheduler(
      {} as SyncRepository,
      {} as SyncService,
      skippedPhase2,
      validateEnvConfig({ ENABLE_PHASE2_CRON: 'false' }),
    );
    await disabledScheduler.scheduledPhase2Ga4AndGscSync(true);
    expect(skippedPhase2.syncFullFromGa4).not.toHaveBeenCalled();
  });

  it('triggers AlertsService after hourly incremental sync and runs 28-day nightly attribution refresh', async () => {
    const connections = [
      { id: 'conn-g', platform: 'GOOGLE', status: 'HEALTHY', mode: 'LIVE' },
      { id: 'conn-m', platform: 'META', status: 'HEALTHY', mode: 'LIVE' },
      { id: 'conn-bad', platform: 'META', status: 'EXPIRED', mode: 'LIVE' },
    ] as unknown as Connection[];

    const syncRepo = {
      listConnections: jest.fn().mockResolvedValue(connections),
    } as unknown as SyncRepository;
    const runSync = jest.fn().mockResolvedValue({ runIds: ['r1'] });
    const syncService = {
      runSync,
      getDefaultEndDate: jest.fn().mockReturnValue('2026-11-29'),
    } as unknown as SyncService;
    const detectAndUpsertAlerts = jest.fn().mockResolvedValue({ detected: 2 });
    const alertsService = { detectAndUpsertAlerts } as unknown as AlertsService;

    const scheduler = new SyncScheduler(
      syncRepo,
      syncService,
      {} as Phase2AnalyticsService,
      validateEnvConfig({ SYNC_ATTRIBUTION_REFRESH_DAYS: '28' }),
      alertsService,
    );

    await scheduler.scheduledIncrementalMetricsSync(true);
    expect(runSync).toHaveBeenCalledTimes(2);
    expect(detectAndUpsertAlerts).toHaveBeenCalledTimes(1);

    runSync.mockClear();
    detectAndUpsertAlerts.mockClear();

    await scheduler.scheduledNightlyAttributionRefresh(true);
    expect(runSync).toHaveBeenCalledWith({
      connectionId: 'conn-g',
      jobs: ['METRICS_DAILY', 'SEARCH_TERMS'],
      from: '2026-11-02',
      to: '2026-11-29',
    });
    expect(runSync).toHaveBeenCalledWith({
      connectionId: 'conn-m',
      jobs: ['METRICS_DAILY'],
      from: '2026-11-02',
      to: '2026-11-29',
    });
    expect(detectAndUpsertAlerts).toHaveBeenCalledTimes(1);
  });
});
