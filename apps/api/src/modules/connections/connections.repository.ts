import { ConnectionStatus, DbMode, Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  AdAccount,
  Connection,
  ConnectionStatus as PrismaConnectionStatus,
  Mode,
  Prisma,
  SyncRun,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export type ConnectionWithAccountsAndRuns = Connection & {
  adAccounts: AdAccount[];
  syncRuns: SyncRun[];
};

@Injectable()
export class ConnectionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listAllWithAccounts(): Promise<ConnectionWithAccountsAndRuns[]> {
    return this.prisma.connection.findMany({
      include: {
        adAccounts: { orderBy: { externalId: 'asc' } },
        syncRuns: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: [{ platform: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async findByIdWithAccounts(id: string): Promise<ConnectionWithAccountsAndRuns | null> {
    return this.prisma.connection.findUnique({
      where: { id },
      include: {
        adAccounts: { orderBy: { externalId: 'asc' } },
        syncRuns: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
    });
  }

  async findByPlatform(platform: Platform): Promise<ConnectionWithAccountsAndRuns[]> {
    return this.prisma.connection.findMany({
      where: { platform },
      include: {
        adAccounts: { orderBy: { externalId: 'asc' } },
        syncRuns: {
          orderBy: { startedAt: 'desc' },
          take: 1,
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listAccounts(platform?: Platform): Promise<AdAccount[]> {
    return this.prisma.adAccount.findMany({
      where: platform ? { platform } : undefined,
      orderBy: [{ platform: 'asc' }, { externalId: 'asc' }],
    });
  }

  async create(input: {
    platform: Platform;
    mode: DbMode;
    label: string;
    encryptedCredentials: string | null;
    keyVersion: number;
    status: ConnectionStatus;
  }): Promise<ConnectionWithAccountsAndRuns> {
    return this.prisma.connection.create({
      data: {
        platform: input.platform,
        mode: input.mode as Mode,
        label: input.label,
        encryptedCredentials: input.encryptedCredentials,
        keyVersion: input.keyVersion,
        status: input.status as PrismaConnectionStatus,
      },
      include: {
        adAccounts: true,
        syncRuns: { take: 1, orderBy: { startedAt: 'desc' } },
      },
    });
  }

  async update(
    id: string,
    data: {
      label?: string;
      mode?: DbMode;
      status?: ConnectionStatus;
      encryptedCredentials?: string | null;
      keyVersion?: number;
    },
  ): Promise<ConnectionWithAccountsAndRuns> {
    return this.prisma.connection.update({
      where: { id },
      data: {
        ...(data.label !== undefined ? { label: data.label } : {}),
        ...(data.mode !== undefined ? { mode: data.mode as Mode } : {}),
        ...(data.status !== undefined ? { status: data.status as PrismaConnectionStatus } : {}),
        ...(data.encryptedCredentials !== undefined
          ? { encryptedCredentials: data.encryptedCredentials }
          : {}),
        ...(data.keyVersion !== undefined ? { keyVersion: data.keyVersion } : {}),
      },
      include: {
        adAccounts: { orderBy: { externalId: 'asc' } },
        syncRuns: { take: 1, orderBy: { startedAt: 'desc' } },
      },
    });
  }

  async updateDiagnostics(
    id: string,
    data: {
      status: ConnectionStatus;
      grantedScopes: string[];
      accessLevel: string | null;
      lastCheckedAt: Date;
      lastError: string | null;
      tokenExpiresAt: Date | null;
    },
  ): Promise<ConnectionWithAccountsAndRuns> {
    return this.prisma.connection.update({
      where: { id },
      data: {
        status: data.status as PrismaConnectionStatus,
        grantedScopes: data.grantedScopes as unknown as Prisma.InputJsonValue,
        accessLevel: data.accessLevel,
        lastCheckedAt: data.lastCheckedAt,
        lastError: data.lastError,
        tokenExpiresAt: data.tokenExpiresAt,
      },
      include: {
        adAccounts: { orderBy: { externalId: 'asc' } },
        syncRuns: { take: 1, orderBy: { startedAt: 'desc' } },
      },
    });
  }
}
