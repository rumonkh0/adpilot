import { UserRole } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import { AuthSession, Prisma, User, UserRole as PrismaUserRole } from '@prisma/client';
import { InvalidStateError } from '../../common/errors/adpilot.error';
import { PrismaService } from '../../prisma/prisma.service';

export type SessionWithUser = AuthSession & { user: User };

const INITIAL_ADMIN_BOOTSTRAP_LOCK_KEY = 948271001;

@Injectable()
export class AuthRepository {
  constructor(private readonly prisma: PrismaService) {}

  async countUsers(): Promise<number> {
    return this.prisma.user.count();
  }

  async countActiveAdmins(): Promise<number> {
    return this.prisma.user.count({
      where: { role: PrismaUserRole.ADMIN, isActive: true },
    });
  }

  async findUserById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async findUserByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
  }

  async listUsers(): Promise<User[]> {
    return this.prisma.user.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async createUser(input: {
    email: string;
    name: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<User> {
    return this.prisma.user.create({
      data: {
        email: input.email.trim().toLowerCase(),
        name: input.name.trim(),
        passwordHash: input.passwordHash,
        role: input.role as PrismaUserRole,
        isActive: true,
      },
    });
  }

  /**
   * Atomically creates the very first ADMIN user using a PostgreSQL advisory transaction lock
   * so concurrent setup/bootstrap calls cannot race.
   */
  async createInitialAdminOnce(
    input: {
      email: string;
      name: string;
      passwordHash: string;
    },
    throwIfInitialized: true,
  ): Promise<User>;
  async createInitialAdminOnce(
    input: {
      email: string;
      name: string;
      passwordHash: string;
    },
    throwIfInitialized: false,
  ): Promise<User | null>;
  async createInitialAdminOnce(
    input: {
      email: string;
      name: string;
      passwordHash: string;
    },
    throwIfInitialized: boolean,
  ): Promise<User | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(${INITIAL_ADMIN_BOOTSTRAP_LOCK_KEY})`);
      const existingCount = await tx.user.count();
      if (existingCount > 0) {
        if (throwIfInitialized) {
          throw new InvalidStateError(
            'Initial admin account is already initialized. Sign in with /api/v1/auth/login.',
          );
        }
        return null;
      }

      return tx.user.create({
        data: {
          email: input.email.trim().toLowerCase(),
          name: input.name.trim(),
          passwordHash: input.passwordHash,
          role: PrismaUserRole.ADMIN,
          isActive: true,
          lastLoginAt: new Date(),
        },
      });
    });
  }

  async updateUser(
    userId: string,
    input: {
      name?: string;
      isActive?: boolean;
      role?: UserRole;
    },
  ): Promise<User> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: userId },
        data: {
          ...(input.name !== undefined ? { name: input.name.trim() } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          ...(input.role !== undefined ? { role: input.role as PrismaUserRole } : {}),
        },
      });

      if (input.isActive === false) {
        await tx.authSession.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return updated;
    });
  }

  async createSessionAndTouchUser(input: {
    userId: string;
    refreshTokenHash: string;
    userAgent?: string | null;
    ipAddress?: string | null;
    expiresAt: Date;
  }): Promise<AuthSession> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.authSession.create({
        data: {
          userId: input.userId,
          refreshTokenHash: input.refreshTokenHash,
          userAgent: input.userAgent ?? null,
          ipAddress: input.ipAddress ?? null,
          expiresAt: input.expiresAt,
          lastUsedAt: now,
        },
      });

      await tx.user.update({
        where: { id: input.userId },
        data: { lastLoginAt: now },
      });

      return session;
    });
  }

  async findSessionByIdWithUser(sessionId: string): Promise<SessionWithUser | null> {
    return this.prisma.authSession.findUnique({
      where: { id: sessionId },
      include: { user: true },
    });
  }

  async findSessionByRefreshHashWithUser(refreshTokenHash: string): Promise<SessionWithUser | null> {
    return this.prisma.authSession.findFirst({
      where: {
        OR: [
          { refreshTokenHash },
          { previousRefreshHashes: { has: refreshTokenHash } },
        ],
      },
      include: { user: true },
    });
  }

  async rotateRefreshSession(input: {
    sessionId: string;
    userId: string;
    oldRefreshTokenHash: string;
    newRefreshTokenHash: string;
    newExpiresAt: Date;
  }): Promise<AuthSession | null> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const res = await tx.authSession.updateMany({
        where: {
          id: input.sessionId,
          refreshTokenHash: input.oldRefreshTokenHash,
          revokedAt: null,
        },
        data: {
          refreshTokenHash: input.newRefreshTokenHash,
          previousRefreshHashes: { push: input.oldRefreshTokenHash },
          expiresAt: input.newExpiresAt,
          lastUsedAt: now,
        },
      });

      if (res.count !== 1) {
        return null;
      }

      await tx.user.update({
        where: { id: input.userId },
        data: { lastLoginAt: now },
      });

      return tx.authSession.findUnique({ where: { id: input.sessionId } });
    });
  }

  async revokeSessionById(sessionId: string, userId?: string): Promise<number> {
    const res = await this.prisma.authSession.updateMany({
      where: {
        id: sessionId,
        ...(userId ? { userId } : {}),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return res.count;
  }

  async revokeSessionByRefreshHash(refreshTokenHash: string, userId?: string): Promise<number> {
    const res = await this.prisma.authSession.updateMany({
      where: {
        refreshTokenHash,
        ...(userId ? { userId } : {}),
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    return res.count;
  }

  async revokeAllUserSessions(userId: string, excludeSessionId?: string): Promise<number> {
    const res = await this.prisma.authSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(excludeSessionId ? { id: { not: excludeSessionId } } : {}),
      },
      data: { revokedAt: new Date() },
    });
    return res.count;
  }

  async countActiveUserSessions(userId: string): Promise<number> {
    return this.prisma.authSession.count({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  async listUserSessions(userId: string): Promise<AuthSession[]> {
    return this.prisma.authSession.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
  }

  async updatePasswordAndRevokeOtherSessions(
    userId: string,
    newPasswordHash: string,
    keepSessionId: string | null,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: newPasswordHash },
      });

      await tx.authSession.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
        },
        data: { revokedAt: new Date() },
      });
    });
  }
}
