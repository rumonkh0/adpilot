import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import {
  AuthMeResponse,
  AuthSessionItem,
  AuthSessionsListResponse,
  AuthStatusResponse,
  AuthTokenResponse,
  ChangePasswordRequest,
  ChangePasswordResponse,
  CreateUserRequest,
  DbMode,
  LoginRequest,
  LogoutRequest,
  LogoutResponse,
  RefreshTokenRequest,
  SetupAdminRequest,
  UpdateUserRequest,
  UserProfile,
  UsersListResponse,
} from '@adpilot/shared';
import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AuthSession, User } from '@prisma/client';
import { AuthContext } from '../../common/auth/auth.types';
import { signAccessJwt } from '../../common/auth/jwt';
import { hashPassword, verifyPassword } from '../../common/auth/password-hash';
import {
  APP_ENV_CONFIG,
  AppEnvConfig,
  resolveJwtSigningSecret,
} from '../../common/config/env.config';
import {
  AuthError,
  InvalidStateError,
  NotFoundError,
  RateLimitError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { AuditService } from '../audit/audit.service';
import { AuthRepository } from './auth.repository';

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
const REFRESH_TOKEN_BYTES = 48;
const DUMMY_SCRYPT_HASH = `scrypt$16384$8$1$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`;

export interface RequestClientMeta {
  readonly userAgent: string | null;
  readonly ipAddress: string | null;
}

function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function safeEqualUtf8(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function mapUserProfile(user: User): UserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function mapSessionItem(session: AuthSession, currentSessionId: string | null): AuthSessionItem {
  return {
    id: session.id,
    userAgent: session.userAgent,
    ipAddress: session.ipAddress,
    createdAt: session.createdAt.toISOString(),
    lastUsedAt: session.lastUsedAt ? session.lastUsedAt.toISOString() : null,
    expiresAt: session.expiresAt.toISOString(),
    revokedAt: session.revokedAt ? session.revokedAt.toISOString() : null,
    isCurrent: currentSessionId !== null && session.id === currentSessionId,
  };
}

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  private readonly loginFailures = new Map<string, number[]>();

  constructor(
    private readonly repo: AuthRepository,
    private readonly auditService: AuditService,
    @Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig,
  ) {}

  private get dbMode(): DbMode {
    return this.envConfig.MODE.toUpperCase() as DbMode;
  }

  private get jwtSecret(): Buffer {
    return resolveJwtSigningSecret(this.envConfig);
  }

  async onModuleInit(): Promise<void> {
    if (process.env['SKIP_PRISMA_AUTO_CONNECT'] === 'true') {
      return;
    }

    if (this.envConfig.MODE === 'live' && !this.envConfig.JWT_SECRET) {
      this.logger.warn(
        'MODE=live is running without explicit JWT_SECRET; using domain-separated derived signing key. Set JWT_SECRET (32+ chars) in production.',
      );
    }

    if (this.envConfig.ADMIN_EMAIL && this.envConfig.ADMIN_PASSWORD) {
      const passwordHash = await hashPassword(this.envConfig.ADMIN_PASSWORD);
      const created = await this.repo.createInitialAdminOnce(
        {
          email: this.envConfig.ADMIN_EMAIL,
          name: this.envConfig.ADMIN_NAME,
          passwordHash,
        },
        false,
      );

      if (created) {
        await this.auditService.record({
          requestId: 'system-bootstrap',
          actor: created.email,
          actorUserId: created.id,
          action: 'auth.bootstrap_env',
          entityType: 'USER',
          entityId: created.id,
          mode: this.dbMode,
          outcome: 'SUCCESS',
          after: { email: created.email, name: created.name, role: created.role },
        });
        this.logger.log(`Initial ADMIN account bootstrapped from env: ${created.email}`);
      }
    }
  }

  async getStatus(): Promise<AuthStatusResponse> {
    const count = await this.repo.countUsers();
    return {
      initialized: count > 0,
      staticApiTokenEnabled: this.envConfig.AUTH_ALLOW_STATIC_API_TOKEN === 'true',
      rolesSupported: ['ADMIN'],
    };
  }

  private assertNotRateLimited(rateKey: string): void {
    const now = Date.now();
    const recent = (this.loginFailures.get(rateKey) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
    if (recent.length === 0) {
      this.loginFailures.delete(rateKey);
      return;
    }
    this.loginFailures.set(rateKey, recent);

    if (recent.length >= LOGIN_MAX_FAILURES) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((LOGIN_WINDOW_MS - (now - oldest)) / 1000));
      throw new RateLimitError('Too many failed login attempts. Please try again later.', {
        retryAfterSeconds,
      });
    }
  }

  private recordLoginFailure(rateKey: string): void {
    const now = Date.now();
    const recent = (this.loginFailures.get(rateKey) ?? []).filter((ts) => now - ts < LOGIN_WINDOW_MS);
    recent.push(now);
    this.loginFailures.set(rateKey, recent);
  }

  private buildAuthResponse(
    user: User,
    session: AuthSession,
    refreshToken: string,
  ): AuthTokenResponse {
    const { token: accessToken, expiresInSeconds } = signAccessJwt(
      {
        userId: user.id,
        sessionId: session.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
      this.jwtSecret,
      this.envConfig.ACCESS_TOKEN_TTL_SECONDS,
    );

    return {
      tokenType: 'Bearer',
      accessToken,
      refreshToken,
      expiresInSeconds,
      user: mapUserProfile(user),
    };
  }

  private createRefreshToken(): { rawToken: string; tokenHash: string; expiresAt: Date } {
    const rawToken = randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
    const tokenHash = hashRefreshToken(rawToken);
    const expiresAt = new Date(
      Date.now() + this.envConfig.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );
    return { rawToken, tokenHash, expiresAt };
  }

  async setupInitialAdmin(
    body: SetupAdminRequest,
    authorizationHeader: string | undefined,
    ctx: RequestContext,
    meta: RequestClientMeta,
  ): Promise<AuthTokenResponse> {
    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      throw new AuthError('Initial admin setup requires Authorization: Bearer <API_TOKEN>.');
    }
    const token = authorizationHeader.slice('Bearer '.length).trim();
    if (!safeEqualUtf8(token, this.envConfig.API_TOKEN)) {
      throw new AuthError('Invalid API token for initial admin setup.');
    }

    const passwordHash = await hashPassword(body.password);
    const user = await this.repo.createInitialAdminOnce(
      {
        email: body.email,
        name: body.name,
        passwordHash,
      },
      true,
    );

    const { rawToken, tokenHash, expiresAt } = this.createRefreshToken();
    const session = await this.repo.createSessionAndTouchUser({
      userId: user.id,
      refreshTokenHash: tokenHash,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: user.email,
      actorUserId: user.id,
      action: 'auth.setup',
      entityType: 'USER',
      entityId: user.id,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { email: user.email, name: user.name, role: user.role },
    });

    return this.buildAuthResponse(user, session, rawToken);
  }

  async login(
    body: LoginRequest,
    ctx: RequestContext,
    meta: RequestClientMeta,
  ): Promise<AuthTokenResponse> {
    const email = body.email.trim().toLowerCase();
    const rateKey = `${email}|${meta.ipAddress ?? 'unknown'}`;
    this.assertNotRateLimited(rateKey);

    const user = await this.repo.findUserByEmail(email);
    const candidateHash = user?.passwordHash ?? DUMMY_SCRYPT_HASH;
    const passwordMatched = await verifyPassword(body.password, candidateHash);

    if (!user || !user.isActive || !passwordMatched) {
      this.recordLoginFailure(rateKey);
      const failureReason =
        user && !user.isActive ? 'User account is deactivated.' : 'Invalid email or password.';
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: email,
        actorUserId: user?.id ?? null,
        action: 'auth.login',
        entityType: 'USER',
        entityId: user?.id ?? null,
        mode: this.dbMode,
        outcome: 'FAILED',
        reason: failureReason,
      });
      throw new AuthError('Invalid email or password.');
    }

    this.loginFailures.delete(rateKey);

    const { rawToken, tokenHash, expiresAt } = this.createRefreshToken();
    const session = await this.repo.createSessionAndTouchUser({
      userId: user.id,
      refreshTokenHash: tokenHash,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      expiresAt,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: user.email,
      actorUserId: user.id,
      action: 'auth.login',
      entityType: 'AUTH_SESSION',
      entityId: session.id,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { email: user.email, role: user.role },
    });

    return this.buildAuthResponse(user, session, rawToken);
  }

  async refresh(body: RefreshTokenRequest, ctx: RequestContext): Promise<AuthTokenResponse> {
    const presentedHash = hashRefreshToken(body.refreshToken);
    const session = await this.repo.findSessionByRefreshHashWithUser(presentedHash);

    if (!session) {
      throw new AuthError('Invalid refresh token.');
    }

    if (session.revokedAt !== null || !safeEqualUtf8(session.refreshTokenHash, presentedHash)) {
      await this.repo.revokeAllUserSessions(session.userId);
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: session.user.email,
        actorUserId: session.user.id,
        action: 'auth.refresh_reuse_detected',
        entityType: 'AUTH_SESSION',
        entityId: session.id,
        mode: this.dbMode,
        outcome: 'BLOCKED',
        reason: 'Stale or revoked refresh token replayed; all active user sessions revoked.',
      });
      throw new AuthError(
        'Refresh token has already been used or revoked. All sessions have been revoked.',
      );
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      await this.repo.revokeSessionById(session.id);
      throw new AuthError('Refresh token has expired.');
    }

    if (!session.user.isActive) {
      await this.repo.revokeAllUserSessions(session.userId);
      throw new AuthError('User account is deactivated.');
    }

    const { rawToken, tokenHash, expiresAt } = this.createRefreshToken();
    const rotated = await this.repo.rotateRefreshSession({
      sessionId: session.id,
      userId: session.userId,
      oldRefreshTokenHash: presentedHash,
      newRefreshTokenHash: tokenHash,
      newExpiresAt: expiresAt,
    });
    if (!rotated) {
      await this.repo.revokeAllUserSessions(session.userId);
      throw new AuthError('Concurrent or stale refresh token detected. All sessions revoked.');
    }

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: session.user.email,
      actorUserId: session.user.id,
      action: 'auth.refresh',
      entityType: 'AUTH_SESSION',
      entityId: session.id,
      mode: this.dbMode,
      outcome: 'SUCCESS',
    });

    return this.buildAuthResponse(session.user, rotated, rawToken);
  }

  async logout(body: LogoutRequest, auth: AuthContext, ctx: RequestContext): Promise<LogoutResponse> {
    let revokedCount = 0;

    if (auth.userId) {
      if (body.allSessions) {
        revokedCount += await this.repo.revokeAllUserSessions(auth.userId);
      } else {
        if (auth.sessionId) {
          revokedCount += await this.repo.revokeSessionById(auth.sessionId, auth.userId);
        }
        if (body.refreshToken) {
          revokedCount += await this.repo.revokeSessionByRefreshHash(
            hashRefreshToken(body.refreshToken),
            auth.userId,
          );
        }
      }
    } else if (body.refreshToken) {
      revokedCount += await this.repo.revokeSessionByRefreshHash(hashRefreshToken(body.refreshToken));
    }

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: auth.userId,
      action: 'auth.logout',
      entityType: 'AUTH_SESSION',
      entityId: auth.sessionId,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { allSessions: body.allSessions, revokedCount },
    });

    return { revokedCount };
  }

  async me(auth: AuthContext, ctx: RequestContext): Promise<AuthMeResponse> {
    if (auth.authType === 'USER_JWT' && auth.userId) {
      const user = await this.repo.findUserById(auth.userId);
      if (!user || !user.isActive) {
        throw new AuthError('User account is missing or inactive.');
      }
      const activeSessionsCount = await this.repo.countActiveUserSessions(user.id);
      return {
        authType: 'USER_JWT',
        actor: user.email,
        role: user.role,
        user: mapUserProfile(user),
        sessionId: auth.sessionId,
        activeSessionsCount,
      };
    }

    return {
      authType: 'STATIC_API_TOKEN',
      actor: ctx.actor,
      role: auth.role,
      user: null,
      sessionId: null,
      activeSessionsCount: 0,
    };
  }

  async listSessions(auth: AuthContext): Promise<AuthSessionsListResponse> {
    if (!auth.userId) {
      throw new ValidationError('Session management requires user JWT authentication.');
    }
    const sessions = await this.repo.listUserSessions(auth.userId);
    return {
      data: sessions.map((s) => mapSessionItem(s, auth.sessionId)),
    };
  }

  async revokeSession(
    sessionId: string,
    auth: AuthContext,
    ctx: RequestContext,
  ): Promise<LogoutResponse> {
    if (!auth.userId) {
      throw new ValidationError('Session management requires user JWT authentication.');
    }
    const revokedCount = await this.repo.revokeSessionById(sessionId, auth.userId);
    if (revokedCount === 0) {
      throw new NotFoundError(`Active session ${sessionId} was not found.`);
    }

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: auth.userId,
      action: 'auth.session_revoke',
      entityType: 'AUTH_SESSION',
      entityId: sessionId,
      mode: this.dbMode,
      outcome: 'SUCCESS',
    });

    return { revokedCount };
  }

  async changePassword(
    body: ChangePasswordRequest,
    auth: AuthContext,
    ctx: RequestContext,
  ): Promise<ChangePasswordResponse> {
    if (!auth.userId) {
      throw new ValidationError('Password change requires user JWT authentication.');
    }
    const user = await this.repo.findUserById(auth.userId);
    if (!user || !user.isActive) {
      throw new NotFoundError('Authenticated user account was not found.');
    }

    const matches = await verifyPassword(body.currentPassword, user.passwordHash);
    if (!matches) {
      await this.auditService.record({
        requestId: ctx.requestId,
        actor: user.email,
        actorUserId: user.id,
        action: 'auth.password_change',
        entityType: 'USER',
        entityId: user.id,
        mode: this.dbMode,
        outcome: 'FAILED',
        reason: 'Current password mismatch.',
      });
      throw new AuthError('Current password is incorrect.');
    }

    if (body.currentPassword === body.newPassword) {
      throw new ValidationError('New password must differ from current password.');
    }

    const newPasswordHash = await hashPassword(body.newPassword);
    await this.repo.updatePasswordAndRevokeOtherSessions(user.id, newPasswordHash, auth.sessionId);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: user.email,
      actorUserId: user.id,
      action: 'auth.password_change',
      entityType: 'USER',
      entityId: user.id,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { otherSessionsRevoked: true },
    });

    return { updated: true };
  }

  async listUsers(): Promise<UsersListResponse> {
    const users = await this.repo.listUsers();
    return {
      data: users.map(mapUserProfile),
    };
  }

  async createUser(body: CreateUserRequest, ctx: RequestContext): Promise<UserProfile> {
    const existing = await this.repo.findUserByEmail(body.email);
    if (existing) {
      throw new InvalidStateError(`User with email ${existing.email} already exists.`);
    }

    const passwordHash = await hashPassword(body.password);
    const created = await this.repo.createUser({
      email: body.email,
      name: body.name,
      passwordHash,
      role: body.role,
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'user.create',
      entityType: 'USER',
      entityId: created.id,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      after: { email: created.email, name: created.name, role: created.role, isActive: created.isActive },
    });

    return mapUserProfile(created);
  }

  async updateUser(
    targetUserId: string,
    body: UpdateUserRequest,
    auth: AuthContext,
    ctx: RequestContext,
  ): Promise<UserProfile> {
    const target = await this.repo.findUserById(targetUserId);
    if (!target) {
      throw new NotFoundError(`User ${targetUserId} was not found.`);
    }

    if (body.isActive === false && target.isActive) {
      if (auth.userId === targetUserId) {
        throw new ValidationError('You cannot deactivate your own active admin account.');
      }
      if (target.role === 'ADMIN') {
        const activeAdmins = await this.repo.countActiveAdmins();
        if (activeAdmins <= 1) {
          throw new ValidationError('Cannot deactivate the last active admin account.');
        }
      }
    }

    const updated = await this.repo.updateUser(targetUserId, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      ...(body.role !== undefined ? { role: body.role } : {}),
    });

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'user.update',
      entityType: 'USER',
      entityId: updated.id,
      mode: this.dbMode,
      outcome: 'SUCCESS',
      before: { name: target.name, role: target.role, isActive: target.isActive },
      after: { name: updated.name, role: updated.role, isActive: updated.isActive },
    });

    return mapUserProfile(updated);
  }
}
