import { ApiErrorResponse } from '@adpilot/shared';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ZodError } from 'zod';
import { RequestWithContext } from '../request-id/request-id.middleware';
import { AdPilotError } from './adpilot.error';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  private logException(
    request: Request,
    status: number,
    code: string,
    message: string,
    requestId: string,
    stack?: string,
  ): void {
    if (process.env['JEST_WORKER_ID'] || process.env['NODE_ENV'] === 'test') {
      return;
    }
    const summary = `${request.method} ${request.originalUrl} -> ${status} ${code}: ${message} [${requestId}]`;
    if (status >= 500) {
      this.logger.error(summary, stack);
    } else {
      this.logger.warn(summary);
    }
  }

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & Partial<RequestWithContext>>();
    const response = ctx.getResponse<Response>();

    const requestId = request.requestId ?? 'unknown';
    response.setHeader('x-request-id', requestId);

    if (exception instanceof AdPilotError) {
      this.logException(
        request,
        exception.httpStatus,
        exception.code,
        exception.message,
        requestId,
        exception.stack,
      );
      const body: ApiErrorResponse = {
        code: exception.code,
        message: exception.message,
        ...(exception.details ? { details: exception.details } : {}),
        requestId,
      };
      response.status(exception.httpStatus).json(body);
      return;
    }

    if (exception instanceof ZodError) {
      const issues = exception.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      this.logException(
        request,
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; '),
        requestId,
      );
      const body: ApiErrorResponse = {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: { issues },
        requestId,
      };
      response.status(HttpStatus.BAD_REQUEST).json(body);
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = status === HttpStatus.NOT_FOUND ? 'NOT_FOUND' : 'INTERNAL_ERROR';
      this.logException(request, status, code, exception.message, requestId, exception.stack);
      const body: ApiErrorResponse = {
        code,
        message: exception.message,
        requestId,
      };
      response.status(status).json(body);
      return;
    }

    const message =
      exception instanceof Error ? exception.message : 'An unexpected internal error occurred.';
    this.logException(
      request,
      HttpStatus.INTERNAL_SERVER_ERROR,
      'INTERNAL_ERROR',
      message,
      requestId,
      exception instanceof Error ? exception.stack : undefined,
    );
    const body: ApiErrorResponse = {
      code: 'INTERNAL_ERROR',
      message,
      requestId,
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
