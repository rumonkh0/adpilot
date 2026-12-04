import { validateEnvConfig } from '../../common/config/env.config';
import { addDaysUtc, formatIsoDateUtc } from '../../common/dates/date.utils';
import { Phase2AnalyticsService } from '../analytics/phase2-analytics.service';
import { SyncRepository } from './sync.repository';
import { SyncScheduler } from './sync.scheduler';
import { SyncService } from './sync.service';

describe('SyncScheduler (GA4 & GSC Phase 2 Cron)', () => {
  const yesterday = addDaysUtc(formatIsoDateUtc(new Date()), -1);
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
});
