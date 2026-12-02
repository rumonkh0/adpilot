import { randomUUID } from 'crypto';
import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthRepository } from '../../modules/auth/auth.repository';
import { resolveJwtSigningSecret, validateEnvConfig } from '../config/env.config';
import { AuthError } from '../errors/adpilot.error';
import { ApiTokenGuard } from './api-token.guard';
import { signAccessJwt } from './jwt';

function buildRequestContext(headers: Record<string, string>) {
  const req: Record<string, unknown> = {
    actor: headers['x-actor'] ?? 'demo-user',
    header: (name: string) => headers[name.toLowerCase()],
  };
  const ctx = {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => req,
    }),
  } as unknown as ExecutionContext;
  return { req, ctx };
}

describe('ApiTokenGuard', () => {
  it('supports static API_TOKEN when enabled and rejects it when AUTH_ALLOW_STATIC_API_TOKEN=false', async () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;
    const repo = {} as AuthRepository;

    const permissiveGuard = new ApiTokenGuard(
      reflector,
      validateEnvConfig({ API_TOKEN: 'dev-static-token', AUTH_ALLOW_STATIC_API_TOKEN: 'true' }),
      repo,
    );
    const { req, ctx } = buildRequestContext({
      authorization: 'Bearer dev-static-token',
      'x-actor': 'cli-script',
    });
    await expect(permissiveGuard.canActivate(ctx)).resolves.toBe(true);
    expect(req['auth']).toMatchObject({ authType: 'STATIC_API_TOKEN', role: 'ADMIN' });
    expect(req['actor']).toBe('cli-script');

    const strictGuard = new ApiTokenGuard(
      reflector,
      validateEnvConfig({ API_TOKEN: 'dev-static-token', AUTH_ALLOW_STATIC_API_TOKEN: 'false' }),
      repo,
    );
    const { ctx: strictCtx } = buildRequestContext({ authorization: 'Bearer dev-static-token' });
    await expect(strictGuard.canActivate(strictCtx)).rejects.toThrow(AuthError);
  });

  it('authenticates active USER_JWT sessions and overrides spoofed X-Actor with verified email', async () => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    const envCfg = validateEnvConfig({
      API_TOKEN: 'dev-static-token',
      AUTH_ALLOW_STATIC_API_TOKEN: 'false',
      JWT_SECRET: 'super-secret-jwt-key-minimum-32-chars-ok',
    });

    const { token } = signAccessJwt(
      {
        userId,
        sessionId,
        email: 'admin@globalbrand.com.bd',
        name: 'Admin User',
        role: 'ADMIN',
      },
      resolveJwtSigningSecret(envCfg),
      900,
    );

    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(false),
    } as unknown as Reflector;

    const findSessionByIdWithUser = jest.fn().mockResolvedValue({
      id: sessionId,
      userId,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: userId,
        email: 'admin@globalbrand.com.bd',
        name: 'Admin User',
        role: 'ADMIN',
        isActive: true,
      },
    });
    const repo = { findSessionByIdWithUser } as unknown as AuthRepository;
    const guard = new ApiTokenGuard(reflector, envCfg, repo);

    const { req, ctx } = buildRequestContext({
      authorization: `Bearer ${token}`,
      'x-actor': 'spoofed-attacker',
    });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req['actor']).toBe('admin@globalbrand.com.bd');
    expect(req['auth']).toEqual({
      authType: 'USER_JWT',
      userId,
      email: 'admin@globalbrand.com.bd',
      name: 'Admin User',
      role: 'ADMIN',
      sessionId,
    });

    findSessionByIdWithUser.mockResolvedValueOnce({
      id: sessionId,
      userId,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: userId,
        email: 'admin@globalbrand.com.bd',
        name: 'Admin User',
        role: 'ADMIN',
        isActive: true,
      },
    });
    await expect(guard.canActivate(ctx)).rejects.toThrow(AuthError);
  });
});
