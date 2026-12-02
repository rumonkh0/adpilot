import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { AuthError } from '../errors/adpilot.error';
import { RequestWithContext } from '../request-id/request-id.middleware';
import { AuthContext } from './auth.types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const req = ctx.switchToHttp().getRequest<Partial<RequestWithContext>>();
    if (!req.auth) {
      throw new AuthError('Authenticated user context is missing.');
    }
    return req.auth;
  },
);
