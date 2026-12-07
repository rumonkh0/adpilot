import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { AsyncLocalStorage } from 'node:async_hooks';
import { AuthContext } from '../auth/auth.types';

export const requestIdContext = new AsyncLocalStorage<string>();

export interface RequestWithContext extends Request {
  requestId: string;
  actor: string;
  auth?: AuthContext;
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = req.header('x-request-id');
  const requestId = incomingId && incomingId.trim().length > 0 ? incomingId.trim() : randomUUID();

  const incomingActor = req.header('x-actor');
  const actor =
    incomingActor && incomingActor.trim().length > 0 ? incomingActor.trim() : 'demo-user';

  const contextualReq = req as RequestWithContext;
  contextualReq.requestId = requestId;
  contextualReq.actor = actor;

  res.setHeader('x-request-id', requestId);
  requestIdContext.run(requestId, next);
}
