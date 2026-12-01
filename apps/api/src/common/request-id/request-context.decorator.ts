import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RequestWithContext } from './request-id.middleware';

export interface RequestContext {
  readonly requestId: string;
  readonly actor: string;
}

export const ReqContext = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): RequestContext => {
    const req = ctx.switchToHttp().getRequest<Partial<RequestWithContext>>();
    return {
      requestId: req.requestId ?? 'system',
      actor: req.actor ?? 'demo-user',
    };
  },
);
