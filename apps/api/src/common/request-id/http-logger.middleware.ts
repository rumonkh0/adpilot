import { Logger } from '@nestjs/common';
import { NextFunction, Request, Response } from 'express';
import { RequestWithContext } from './request-id.middleware';

const httpLogger = new Logger('HTTP');

function isTestEnv(): boolean {
  return Boolean(process.env['JEST_WORKER_ID'] || process.env['NODE_ENV'] === 'test');
}

/**
 * Logs incoming HTTP requests upon response completion with method, path, status,
 * duration, and requestId (without logging headers or bodies that could hold secrets).
 */
export function httpLoggerMiddleware(req: Request, res: Response, next: NextFunction): void {
  if (isTestEnv()) {
    next();
    return;
  }

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    const requestId = (req as Partial<RequestWithContext>).requestId ?? 'unknown';
    const message = `${req.method} ${req.originalUrl} ${res.statusCode} (${durationMs}ms) [${requestId}]`;

    if (res.statusCode >= 500) {
      httpLogger.error(message);
    } else if (res.statusCode >= 400) {
      httpLogger.warn(message);
    } else {
      httpLogger.log(message);
    }
  });

  next();
}
