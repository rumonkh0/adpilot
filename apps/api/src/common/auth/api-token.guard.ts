import { timingSafeEqual } from 'crypto';
import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthRepository } from '../../modules/auth/auth.repository';
import { APP_ENV_CONFIG, AppEnvConfig, resolveJwtSigningSecret } from '../config/env.config';
import { AuthError } from '../errors/adpilot.error';
import { RequestWithContext } from '../request-id/request-id.middleware';
import { verifyAccessJwt } from './jwt';
import { IS_PUBLIC_KEY } from './public.decorator';

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

@Injectable()
export class ApiTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
    private readonly authRepository: AuthRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const authHeader = request.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthError('Missing or malformed Authorization Bearer token.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AuthError('Missing Authorization Bearer token.');
    }

    // 1. Check legacy/service static API token (can be disabled via AUTH_ALLOW_STATIC_API_TOKEN=false)
    if (safeEqualUtf8(token, this.envConfig.API_TOKEN)) {
      if (this.envConfig.AUTH_ALLOW_STATIC_API_TOKEN === 'false') {
        throw new AuthError(
          'Static API token authentication is disabled. Sign in via /api/v1/auth/login.',
        );
      }

      request.auth = {
        authType: 'STATIC_API_TOKEN',
        userId: null,
        email: null,
        name: null,
        role: 'ADMIN',
        sessionId: null,
      };
      return true;
    }

    // 2. Verify signed HS256 JWT access token + active DB session & user
    if (token.split('.').length === 3) {
      const claims = verifyAccessJwt(token, resolveJwtSigningSecret(this.envConfig));
      const session = await this.authRepository.findSessionByIdWithUser(claims.sid);

      if (
        !session ||
        session.userId !== claims.sub ||
        session.revokedAt !== null ||
        session.expiresAt.getTime() <= Date.now() ||
        !session.user.isActive
      ) {
        throw new AuthError('Authentication session is inactive or has been revoked.');
      }

      request.auth = {
        authType: 'USER_JWT',
        userId: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role,
        sessionId: session.id,
      };
      // Override self-reported X-Actor header with verified authenticated email
      request.actor = session.user.email;
      return true;
    }

    throw new AuthError('Invalid API token.');
  }
}
