import { GoogleAdapter } from '../src/adapters/google/google.adapter';
import { GuardedWriteExecutor } from '../src/common/write-pipeline/guarded-write.executor';
import { AuditService } from '../src/modules/audit/audit.service';
import { ConnectionAdapterResolver } from '../src/modules/connections/connection-adapter.resolver';
import { PlatformOpsRepository } from '../src/modules/platform-ops/platform-ops.repository';
import { PlatformOpsService } from '../src/modules/platform-ops/platform-ops.service';

describe('Google conversion upload response', () => {
  const ctx = { requestId: 'req-123', actor: 'tester' };
  const event = {
    eventId: 'event-1',
    eventName: 'Purchase',
    eventTime: '2026-12-01T00:00:00Z',
    valueMicros: '1000000',
    currency: 'USD',
  };

  function setup(googleResponse: object) {
    const adapter = new GoogleAdapter({
      credentials: {
        clientId: 'id',
        clientSecret: 'secret',
        refreshToken: 'refresh',
        customerId: '123',
      },
      mode: 'SANDBOX',
      httpClient: {
        async request(req) {
          const body = req.url.endsWith('/token') ? { access_token: 'fixture' } : googleResponse;
          return { status: 200, headers: {}, bodyText: JSON.stringify(body) };
        },
      },
    });
    const record = jest.fn().mockResolvedValue(undefined);
    const writeExecutor = new GuardedWriteExecutor({ record } as unknown as AuditService);
    const repo = {
      findTrackerWithAccount: jest.fn().mockResolvedValue({
        id: 'tracker-id',
        externalId: '456',
        platform: 'GOOGLE',
        kind: 'GOOGLE_CONVERSION_ACTION',
        account: { externalId: '123', connection: { mode: 'SANDBOX' } },
      }),
      findExistingEventDedupeKeys: jest.fn().mockResolvedValue(new Set<string>()),
      createConversionEventLogs: jest.fn().mockResolvedValue([]),
    };
    const resolver = { forConnection: () => adapter } as unknown as ConnectionAdapterResolver;
    const service = new PlatformOpsService(
      repo as unknown as PlatformOpsRepository,
      resolver,
      writeExecutor,
    );
    return { service, record, repo };
  }

  it('persists an unindexed Google rejection and returns an audited 422 with the provider reason', async () => {
    const { service, record, repo } = setup({
      partialFailureError: {
        code: 7,
        message: 'Access denied',
        details: [
          {
            errors: [
              { errorCode: { notAllowlistedError: 'CUSTOMER_NOT_ALLOWLISTED_FOR_THIS_FEATURE' } },
            ],
          },
        ],
      },
    });
    const request = { trackerId: 'tracker-id', events: [event, event] };
    await expect(service.sendConversionEvents(request, ctx)).rejects.toMatchObject({
      httpStatus: 422,
      details: {
        sent: 0,
        deduplicatedSkipped: 1,
        failures: [
          {
            index: 0,
            message: expect.stringContaining('CUSTOMER_NOT_ALLOWLISTED_FOR_THIS_FEATURE'),
          },
        ],
      },
    });
    expect(repo.createConversionEventLogs).toHaveBeenCalledWith([
      expect.objectContaining({ dedupeKey: 'tracker-id:event-1', status: 'FAILED' }),
    ]);
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ outcome: 'FAILED' }));
  });

  it('returns the original request index of a rejected event alongside accepted and deduplicated counts', async () => {
    const { service, repo } = setup({
      results: [{ gclid: 'accepted' }, {}],
      partialFailureError: {
        code: 3,
        details: [
          {
            errors: [
              {
                message: 'Click expired',
                location: { fieldPathElements: [{ fieldName: 'conversions', index: 1 }] },
              },
            ],
          },
        ],
      },
    });
    const events = [event, event, { ...event, eventId: 'event-2' }];
    await expect(
      service.sendConversionEvents({ trackerId: 'tracker-id', events }, ctx),
    ).resolves.toEqual({
      sent: 1,
      deduplicatedSkipped: 1,
      failures: [{ index: 2, message: 'Click expired' }],
    });
    expect(repo.createConversionEventLogs).toHaveBeenCalledWith([
      expect.objectContaining({ dedupeKey: 'tracker-id:event-1', status: 'SENT' }),
      expect.objectContaining({ dedupeKey: 'tracker-id:event-2', status: 'FAILED' }),
    ]);
  });
});
