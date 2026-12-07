import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { requestIdContext } from '../request-id/request-id.middleware';
import { ApiCallLogEntry, ApiCallLogWriter } from './http-client';

@Injectable()
export class ApiCallLogService {
  constructor(@Optional() private readonly prisma?: PrismaService) {}

  createWriter(requestId?: string): ApiCallLogWriter | undefined {
    if (!this.prisma) return undefined;
    const prisma = this.prisma;
    return async (entry: ApiCallLogEntry) => {
      try {
        await prisma.apiCallLog.create({
          data: {
            platform: entry.platform,
            mode: entry.mode,
            endpoint: entry.endpoint,
            statusCode: entry.statusCode,
            latencyMs: entry.latencyMs,
            retryCount: entry.retryCount,
            error: entry.error,
            requestId: entry.requestId ?? requestId ?? requestIdContext.getStore() ?? null,
          },
        });
      } catch {
        // Logging failure must never break platform operations
      }
    };
  }
}
