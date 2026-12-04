import { ConnectionStatus, DbMode, MarketingProvider, Platform } from '@adpilot/shared';
import { Injectable } from '@nestjs/common';
import {
  AdAccount,
  Connection,
  ConnectionStatus as PrismaConnectionStatus,
  MarketingIntegration,
  MarketingProvider as PrismaMarketingProvider,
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

  // ─── Marketing Integrations (GA4 / GSC) ───

  async listMarketingIntegrations(): Promise<MarketingIntegration[]> {
    return this.prisma.marketingIntegration.findMany({
      orderBy: { provider: 'asc' },
    });
  }

  async findMarketingIntegration(provider: MarketingProvider): Promise<MarketingIntegration | null> {
    return this.prisma.marketingIntegration.findUnique({
      where: { provider: provider as PrismaMarketingProvider },
    });
  }

  async upsertMarketingIntegration(input: {
    provider: MarketingProvider;
    label: string;
    mode: DbMode;
    status: ConnectionStatus;
    externalPropertyId: string | null;
    encryptedCredentials?: string | null;
    grantedScopes?: string[] | null;
  }): Promise<MarketingIntegration> {
    return this.prisma.marketingIntegration.upsert({
      where: { provider: input.provider as PrismaMarketingProvider },
      update: {
        label: input.label,
        mode: input.mode as Mode,
        status: input.status as PrismaConnectionStatus,
        externalPropertyId: input.externalPropertyId,
        ...(input.encryptedCredentials !== undefined
          ? { encryptedCredentials: input.encryptedCredentials }
          : {}),
        ...(input.grantedScopes !== undefined
          ? {
              grantedScopes:
                input.grantedScopes === null
                  ? Prisma.JsonNull
                  : (input.grantedScopes as unknown as Prisma.InputJsonValue),
            }
          : {}),
      },
      create: {
        provider: input.provider as PrismaMarketingProvider,
        label: input.label,
        mode: input.mode as Mode,
        status: input.status as PrismaConnectionStatus,
        externalPropertyId: input.externalPropertyId,
        encryptedCredentials: input.encryptedCredentials ?? null,
        grantedScopes:
          input.grantedScopes !== undefined && input.grantedScopes !== null
            ? (input.grantedScopes as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
      },
    });
  }

  async updateMarketingIntegrationDiagnostics(
    provider: MarketingProvider,
    data: {
      status: ConnectionStatus;
      grantedScopes: string[];
      lastCheckedAt: Date;
      lastError: string | null;
    },
  ): Promise<MarketingIntegration> {
    return this.prisma.marketingIntegration.update({
      where: { provider: provider as PrismaMarketingProvider },
      data: {
        status: data.status as PrismaConnectionStatus,
        grantedScopes: data.grantedScopes as unknown as Prisma.InputJsonValue,
        lastCheckedAt: data.lastCheckedAt,
        lastError: data.lastError,
      },
    });
  }
}
