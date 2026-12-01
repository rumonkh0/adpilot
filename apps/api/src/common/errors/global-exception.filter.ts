import { ApiErrorResponse } from '@adpilot/shared';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Request, Response } from 'express';
import { ZodError } from 'zod';
import { RequestWithContext } from '../request-id/request-id.middleware';
import { AdPilotError } from './adpilot.error';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request & Partial<RequestWithContext>>();
    const response = ctx.getResponse<Response>();

    const requestId = request.requestId ?? 'unknown';
    response.setHeader('x-request-id', requestId);

    if (exception instanceof AdPilotError) {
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
      const body: ApiErrorResponse = {
        code: status === HttpStatus.NOT_FOUND ? 'NOT_FOUND' : 'INTERNAL_ERROR',
        message: exception.message,
        requestId,
      };
      response.status(status).json(body);
      return;
    }

    const message =
      exception instanceof Error ? exception.message : 'An unexpected internal error occurred.';
    const body: ApiErrorResponse = {
      code: 'INTERNAL_ERROR',
      message,
      requestId,
    };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(body);
  }
}
