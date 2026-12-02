import { createHmac, timingSafeEqual } from 'crypto';
import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { APP_ENV_CONFIG, AppEnvConfig } from '../config/env.config';
import { AuthError } from '../errors/adpilot.error';

interface RequestWithRawBody extends Request {
  rawBody?: Buffer;
}

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Authenticates first-party storefront webhook requests using either:
 * 1) HMAC-SHA256 signature in `X-Webhook-Signature: sha256=<hex>` verified against `WEBHOOK_SECRET`, or
 * 2) Standard `Authorization: Bearer <API_TOKEN>`.
 */
@Injectable()
export class WebhookAuthGuard implements CanActivate {
  constructor(@Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithRawBody>();

    const signatureHeader = request.header('x-webhook-signature');
    if (signatureHeader) {
      if (!this.envConfig.WEBHOOK_SECRET) {
        throw new AuthError('Webhook HMAC verification requested, but WEBHOOK_SECRET is not configured.');
      }

      const providedHex = signatureHeader.startsWith('sha256=')
        ? signatureHeader.slice('sha256='.length).trim().toLowerCase()
        : signatureHeader.trim().toLowerCase();

      if (!/^[a-f0-9]{64}$/.test(providedHex)) {
        throw new AuthError('Invalid webhook signature format.');
      }

      const rawPayload =
        request.rawBody ?? Buffer.from(JSON.stringify(request.body ?? {}), 'utf8');
      const expectedHex = createHmac('sha256', this.envConfig.WEBHOOK_SECRET)
        .update(rawPayload)
        .digest('hex');

      const providedBuf = Buffer.from(providedHex, 'hex');
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
        throw new AuthError('Invalid webhook HMAC signature.');
      }

      return true;
    }

    const authHeader = request.header('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      if (safeEqualUtf8(token, this.envConfig.API_TOKEN)) {
        return true;
      }
      throw new AuthError('Invalid API token.');
    }

    throw new AuthError('Missing webhook signature (X-Webhook-Signature) or Bearer token.');
  }
}
