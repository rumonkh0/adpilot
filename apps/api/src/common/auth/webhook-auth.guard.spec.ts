import { createHmac } from 'crypto';
import { ExecutionContext } from '@nestjs/common';
import { validateEnvConfig } from '../config/env.config';
import { AuthError } from '../errors/adpilot.error';
import { WebhookAuthGuard } from './webhook-auth.guard';

function makeContext(headers: Record<string, string | undefined>, body: unknown, rawBody?: Buffer): ExecutionContext {
  const req = {
    body,
    rawBody,
    header(name: string) {
      return headers[name.toLowerCase()];
    },
  };
  return {
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
}

describe('WebhookAuthGuard', () => {
  const secret = 'globalbrand-webhook-secret-key-2026';
  const env = validateEnvConfig({
    API_TOKEN: 'adpilot-test-token',
    WEBHOOK_SECRET: secret,
  });
  const guard = new WebhookAuthGuard(env);

  it('allows valid HMAC-SHA256 signature over rawBody', () => {
    const raw = Buffer.from('{"orders":[{"externalId":"ord-1"}]}', 'utf8');
    const sig = createHmac('sha256', secret).update(raw).digest('hex');
    const ctx = makeContext({ 'x-webhook-signature': `sha256=${sig}` }, { orders: [{ externalId: 'ord-1' }] }, raw);
    expect(guard.canActivate(ctx)).toBe(true);
  });

  it('rejects invalid HMAC-SHA256 signature with AuthError', () => {
    const raw = Buffer.from('{"orders":[]}', 'utf8');
    const badSig = 'a'.repeat(64);
    const ctx = makeContext({ 'x-webhook-signature': `sha256=${badSig}` }, { orders: [] }, raw);
    expect(() => guard.canActivate(ctx)).toThrow(AuthError);
  });

  it('allows valid Bearer token fallback and rejects missing credentials', () => {
    const okCtx = makeContext({ authorization: 'Bearer adpilot-test-token' }, {});
    expect(guard.canActivate(okCtx)).toBe(true);

    const badCtx = makeContext({}, {});
    expect(() => guard.canActivate(badCtx)).toThrow(AuthError);
  });
});
