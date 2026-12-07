import { PrismaService } from '../../prisma/prisma.service';
import { requestIdContext } from '../request-id/request-id.middleware';
import { ApiCallLogService } from './api-call-log.service';

describe('ApiCallLogService', () => {
  it('returns undefined when PrismaService is not provided', () => {
    const service = new ApiCallLogService();
    expect(service.createWriter()).toBeUndefined();
  });

  it('persists apiCallLog entries with requestId defaulting to null', async () => {
    const create = jest.fn().mockResolvedValue({});
    const mockPrisma = { apiCallLog: { create } } as unknown as PrismaService;
    const service = new ApiCallLogService(mockPrisma);

    const writer = service.createWriter();
    expect(writer).toBeDefined();

    await writer!({
      platform: 'GOOGLE',
      mode: 'SANDBOX',
      endpoint: '/v1/test',
      statusCode: 200,
      latencyMs: 42,
      retryCount: 0,
      error: null,
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        platform: 'GOOGLE',
        mode: 'SANDBOX',
        endpoint: '/v1/test',
        statusCode: 200,
        latencyMs: 42,
        retryCount: 0,
        error: null,
        requestId: null,
      },
    });
  });

  it('swallows persistence errors so logging never breaks platform operations', async () => {
    const create = jest.fn().mockRejectedValue(new Error('DB connection lost'));
    const mockPrisma = { apiCallLog: { create } } as unknown as PrismaService;
    const service = new ApiCallLogService(mockPrisma);

    const writer = service.createWriter()!;
    await expect(
      writer({
        platform: 'META',
        mode: 'LIVE',
        endpoint: '/v1/insights',
        statusCode: 500,
        latencyMs: 120,
        retryCount: 2,
        error: 'Internal Server Error',
        requestId: 'req-123',
      }),
    ).resolves.toBeUndefined();
  });

  it('keeps concurrent inbound IDs separate and preserves explicit sync-run IDs', async () => {
    const create = jest.fn().mockResolvedValue({});
    const service = new ApiCallLogService({ apiCallLog: { create } } as unknown as PrismaService);
    const entry = {
      platform: 'GOOGLE',
      mode: 'SANDBOX',
      endpoint: '/search',
      statusCode: 200,
      latencyMs: 1,
      retryCount: 0,
      error: null,
    } as const;

    await Promise.all([
      requestIdContext.run('http-1', async () => {
        await Promise.resolve();
        await service.createWriter()!(entry);
      }),
      requestIdContext.run('http-2', async () => {
        await service.createWriter('sync-run')!({ ...entry, endpoint: '/sync' });
        await service.createWriter()!({ ...entry, endpoint: '/discover' });
      }),
    ]);
    expect(create.mock.calls.map(([call]) => call.data)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ endpoint: '/search', requestId: 'http-1' }),
        expect.objectContaining({ endpoint: '/discover', requestId: 'http-2' }),
        expect.objectContaining({ endpoint: '/sync', requestId: 'sync-run' }),
      ]),
    );
  });
});
