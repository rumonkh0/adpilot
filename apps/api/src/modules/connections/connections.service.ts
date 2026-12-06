import {
  AccountsListResponse,
  ConnectionDiagnostic,
  ConnectionItem,
  ConnectionsListResponse,
  CreateConnectionRequest,
  DbMode,
  GoogleCredentialsInput,
  GoogleCredentialsInputSchema,
  HealthConnectionsResponse,
  MarketingConnectionDiagnostic,
  MarketingIntegrationItem,
  MarketingIntegrationsListResponse,
  MarketingOAuthCredentials,
  MarketingOAuthCredentialsSchema,
  MarketingProvider,
  MetaCredentialsInput,
  MetaCredentialsInputSchema,
  Platform,
  TestConnectionRequest,
  UpdateConnectionRequest,
  UpsertMarketingIntegrationRequest,
} from '@adpilot/shared';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { Connection, MarketingIntegration } from '@prisma/client';
import { z } from 'zod';
import { AdapterFactory, PlatformCredentialsOverride } from '../../adapters/adapter.factory';
import {
  MARKETING_SOURCE_FACTORY,
  MarketingSourceFactory,
} from '../../adapters/google-marketing/marketing-sources';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import {
  ConnectionUnavailableError,
  NotFoundError,
  ValidationError,
} from '../../common/errors/adpilot.error';
import { RequestContext } from '../../common/request-id/request-context.decorator';
import { AuditService } from '../audit/audit.service';
import {
  ConnectionsRepository,
  ConnectionWithAccountsAndRuns,
} from './connections.repository';
import { TokenVaultService } from './token-vault.service';

function extractScopes(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  return raw.filter((v): v is string => typeof v === 'string');
}

function mapConnection(c: ConnectionWithAccountsAndRuns): ConnectionItem {
  return {
    id: c.id,
    platform: c.platform,
    label: c.label,
    mode: c.mode,
    status: c.status,
    accessLevel: c.accessLevel,
    grantedScopes: extractScopes(c.grantedScopes),
    lastCheckedAt: c.lastCheckedAt ? c.lastCheckedAt.toISOString() : null,
    lastError: c.lastError,
    tokenExpiresAt: c.tokenExpiresAt ? c.tokenExpiresAt.toISOString() : null,
    hasCredentials: Boolean(c.encryptedCredentials),
    accounts: c.adAccounts.map((a) => ({
      id: a.id,
      externalId: a.externalId,
      name: a.name,
      currency: a.currency,
      timezone: a.timezone,
      status: a.status,
    })),
  };
}

function mapLastSync(c: ConnectionWithAccountsAndRuns): ConnectionDiagnostic['lastSync'] {
  const latest = c.syncRuns[0];
  if (!latest) return null;
  return {
    job: latest.job,
    status: latest.status,
    at: (latest.finishedAt ?? latest.startedAt).toISOString(),
    error: latest.error,
  };
}

const PLATFORM_CREDENTIAL_SCHEMAS: Readonly<
  Record<Platform, z.ZodType<GoogleCredentialsInput | MetaCredentialsInput>>
> = {
  GOOGLE: GoogleCredentialsInputSchema,
  META: MetaCredentialsInputSchema,
};

@Injectable()
export class ConnectionsService {
  constructor(
    private readonly repo: ConnectionsRepository,
    private readonly tokenVault: TokenVaultService,
    private readonly adapterFactory: AdapterFactory,
    private readonly auditService: AuditService,
    @Optional() @Inject(APP_ENV_CONFIG) private readonly envConfig?: AppEnvConfig,
    @Optional()
    @Inject(MARKETING_SOURCE_FACTORY)
    private readonly marketingSources?: MarketingSourceFactory,
  ) {}

  private validatePlatformCredentials(
    platform: Platform,
    credentials: Record<string, unknown>,
  ): GoogleCredentialsInput | MetaCredentialsInput {
    return PLATFORM_CREDENTIAL_SCHEMAS[platform].parse(credentials);
  }

  private hasEnvCredentials(platform: Platform): boolean {
    if (!this.envConfig) return false;
    if (platform === 'GOOGLE') {
      return Boolean(
        this.envConfig.GOOGLE_ADS_CLIENT_ID &&
          this.envConfig.GOOGLE_ADS_CLIENT_SECRET &&
          this.envConfig.GOOGLE_ADS_REFRESH_TOKEN &&
          this.envConfig.GOOGLE_ADS_CUSTOMER_ID,
      );
    }
    return Boolean(
      this.envConfig.META_APP_ID &&
        this.envConfig.META_APP_SECRET &&
        this.envConfig.META_SYSTEM_USER_TOKEN &&
        this.envConfig.META_AD_ACCOUNT_ID,
    );
  }

  resolveCredentials(connection: Connection): PlatformCredentialsOverride | undefined {
    if (connection.mode === 'DEMO' || !connection.encryptedCredentials) {
      return undefined;
    }
    const decrypted = this.tokenVault.decryptJson<Record<string, unknown>>(
      connection.encryptedCredentials,
    );
    const parsed = PLATFORM_CREDENTIAL_SCHEMAS[connection.platform].safeParse(decrypted);
    if (!parsed.success) {
      throw new ConnectionUnavailableError(
        `Stored credentials for ${connection.platform} connection "${connection.label}" are invalid or corrupted.`,
        {
          connectionId: connection.id,
          platform: connection.platform,
          issues: parsed.error.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        },
      );
    }
    return parsed.data;
  }

  async listConnections(): Promise<ConnectionsListResponse> {
    const items = await this.repo.listAllWithAccounts();
    return { data: items.map(mapConnection) };
  }

  async listAccounts(platform?: Platform): Promise<AccountsListResponse> {
    const accounts = await this.repo.listAccounts(platform);
    return {
      data: accounts.map((a) => ({
        id: a.id,
        connectionId: a.connectionId,
        platform: a.platform,
        externalId: a.externalId,
        name: a.name,
        currency: a.currency,
        timezone: a.timezone,
        status: a.status,
        managerId: a.managerId,
      })),
    };
  }

  async createConnection(
    body: CreateConnectionRequest,
    ctx: RequestContext,
  ): Promise<ConnectionItem> {
    let encryptedCredentials: string | null = null;
    let keyVersion = 1;

    if (body.mode !== 'DEMO' && !body.credentials && !this.hasEnvCredentials(body.platform)) {
      throw new ValidationError(
        `Credentials are required when creating a ${body.mode} connection for ${body.platform}.`,
      );
    }

    if (body.credentials) {
      const validatedCreds = this.validatePlatformCredentials(body.platform, body.credentials);
      const encrypted = this.tokenVault.encryptJson(validatedCreds);
      encryptedCredentials = encrypted.encryptedCredentials;
      keyVersion = encrypted.keyVersion;
    }

    const created = await this.repo.create({
      platform: body.platform,
      mode: body.mode,
      label: body.label,
      encryptedCredentials,
      keyVersion,
      status: body.mode === 'DEMO' ? 'HEALTHY' : 'PENDING',
    });

    const mapped = mapConnection(created);

    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'connection.create',
      entityType: 'CONNECTION',
      entityId: created.id,
      platform: created.platform,
      mode: created.mode as DbMode,
      outcome: 'SUCCESS',
      // Never log raw or encrypted credentials in audit_log
      after: {
        id: mapped.id,
        platform: mapped.platform,
        label: mapped.label,
        mode: mapped.mode,
        status: mapped.status,
        hasCredentials: mapped.hasCredentials,
      },
    });

    return mapped;
  }

  async updateConnection(
    id: string,
    body: UpdateConnectionRequest,
    ctx: RequestContext,
  ): Promise<ConnectionItem> {
    const existing = await this.repo.findByIdWithAccounts(id);
    if (!existing) {
      throw new NotFoundError(`Connection ${id} was not found.`);
    }

    let encryptedCredentials: string | null | undefined = undefined;
    let keyVersion: number | undefined = undefined;

    if (body.credentials) {
      const validatedCreds = this.validatePlatformCredentials(existing.platform, body.credentials);
      const encrypted = this.tokenVault.encryptJson(validatedCreds);
      encryptedCredentials = encrypted.encryptedCredentials;
      keyVersion = encrypted.keyVersion;
    }

    if (existing.adAccounts.length > 0 && body.mode !== undefined && body.mode !== existing.mode) {
      throw new ValidationError('Create a new connection to change the mode of an already synced account.');
    }

    const nextMode = body.mode ?? existing.mode;
    const credentialsChanged = body.credentials !== undefined || nextMode !== existing.mode;
    const updated = await this.repo.update(id, {
      label: body.label,
      mode: body.mode,
      status: body.status ?? (credentialsChanged ? (nextMode === 'DEMO' ? 'HEALTHY' : 'PENDING') : undefined),
      encryptedCredentials,
      keyVersion,
    });

    const mapped = mapConnection(updated);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor, actorUserId: ctx.actorUserId ?? null,
      action: 'connection.update',
      entityType: 'CONNECTION',
      entityId: updated.id,
      platform: updated.platform,
      mode: updated.mode as DbMode,
      outcome: 'SUCCESS',
      before: {
        label: existing.label,
        mode: existing.mode,
        status: existing.status,
        hasCredentials: Boolean(existing.encryptedCredentials),
      },
      after: {
        label: mapped.label,
        mode: mapped.mode,
        status: mapped.status,
        hasCredentials: mapped.hasCredentials,
      },
    });

    return mapped;
  }

  async testConnection(
    platform: Platform,
    body: TestConnectionRequest,
  ): Promise<ConnectionDiagnostic> {
    let target: ConnectionWithAccountsAndRuns | null = null;

    if (body.connectionId) {
      target = await this.repo.findByIdWithAccounts(body.connectionId);
      if (!target || target.platform !== platform) {
        throw new NotFoundError(
          `Connection ${body.connectionId} was not found for platform ${platform}.`,
        );
      }
    } else {
      const matches = await this.repo.findByPlatform(platform);
      if (matches.length === 0) {
        throw new NotFoundError(`No connection configured for platform ${platform}.`);
      }
      if (matches.length > 1) {
        throw new ValidationError(
          `Multiple connections exist for ${platform}; specify connectionId in request body.`,
        );
      }
      target = matches[0]!;
    }

    const creds = this.resolveCredentials(target);
    const adapter = this.adapterFactory.getAdapter(target.platform, target.mode, creds);
    const report = await adapter.checkConnection();

    const firstFailedCheck = report.checks.find((c) => !c.ok);
    const updated = await this.repo.updateDiagnostics(target.id, {
      status: report.status,
      grantedScopes: report.grantedScopes,
      accessLevel: report.accessLevel ?? null,
      lastCheckedAt: new Date(),
      lastError: firstFailedCheck?.message ?? null,
      tokenExpiresAt: report.tokenExpiresAt ? new Date(report.tokenExpiresAt) : null,
    });

    return {
      connectionId: updated.id,
      platform: updated.platform,
      label: updated.label,
      mode: updated.mode,
      status: report.status,
      checks: report.checks,
      lastSync: mapLastSync(updated),
      whatToFix: report.whatToFix,
    };
  }

  async getHealthDiagnostics(): Promise<HealthConnectionsResponse> {
    const connections = await this.repo.listAllWithAccounts();
    const diagnostics: ConnectionDiagnostic[] = [];

    for (const conn of connections) {
      if (conn.mode === 'DEMO') {
        const adapter = this.adapterFactory.getAdapter(conn.platform, 'DEMO');
        const report = await adapter.checkConnection();
        diagnostics.push({
          connectionId: conn.id,
          platform: conn.platform,
          label: conn.label,
          mode: conn.mode,
          status: report.status,
          checks: report.checks,
          lastSync: mapLastSync(conn),
          whatToFix: report.whatToFix,
        });
        continue;
      }

      const scopes = extractScopes(conn.grantedScopes) ?? [];
      let missingScopes: string[] = [];
      if (conn.lastCheckedAt !== null) {
        if (conn.platform === 'GOOGLE') {
          if (!scopes.includes('https://www.googleapis.com/auth/adwords')) {
            missingScopes = ['https://www.googleapis.com/auth/adwords'];
          }
        } else {
          const hasMetaReporting =
            scopes.includes('ads_read') || scopes.includes('ads_management');
          if (!hasMetaReporting) {
            missingScopes = ['ads_read'];
          }
        }
      }

      const hasCreds = Boolean(conn.encryptedCredentials) || this.hasEnvCredentials(conn.platform);
      const tokenOk = hasCreds && conn.status !== 'EXPIRED';
      const accountVisible = conn.adAccounts.length > 0 && conn.status !== 'FAILED';
      const whatToFix: string[] = [];

      if (!hasCreds) {
        whatToFix.push(`Supply encrypted credentials for ${conn.platform} connection "${conn.label}".`);
      }
      if (conn.status === 'EXPIRED') {
        whatToFix.push(`Refresh or regenerate the expired ${conn.platform} access/refresh token.`);
      }
      if (missingScopes.length > 0) {
        whatToFix.push(`Grant missing ${conn.platform} scopes: ${missingScopes.join(', ')}.`);
      }
      if (conn.status === 'PENDING') {
        whatToFix.push(`Run POST /api/v1/connections/${conn.platform}/test to verify live connectivity.`);
      }
      if (conn.lastError) {
        whatToFix.push(`Resolve last error: ${conn.lastError}`);
      }

      diagnostics.push({
        connectionId: conn.id,
        platform: conn.platform,
        label: conn.label,
        mode: conn.mode,
        status: conn.status,
        checks: [
          {
            name: 'token_valid',
            ok: tokenOk,
            ...(tokenOk ? {} : { message: conn.lastError ?? 'Token missing or expired.' }),
          },
          {
            name: 'required_scopes',
            ok: missingScopes.length === 0,
            ...(missingScopes.length > 0
              ? {
                  missing: missingScopes,
                  message: `${conn.platform}: ${missingScopes.join(', ')} permission is missing.`,
                }
              : {}),
          },
          {
            name: 'ad_account_visible',
            ok: accountVisible,
            ...(accountVisible
              ? { value: conn.adAccounts[0]?.externalId }
              : { message: 'No synced ad accounts visible yet; run connection test and ACCOUNTS sync.' }),
          },
          {
            name: 'api_access_level',
            ok: conn.status !== 'FAILED',
            value: conn.accessLevel ?? 'UNKNOWN',
          },
        ],
        lastSync: mapLastSync(conn),
        whatToFix,
      });
    }

    const unhealthyCount = diagnostics.filter((d) => d.status !== 'HEALTHY').length;
    const overall: 'HEALTHY' | 'DEGRADED' | 'FAILED' =
      diagnostics.length === 0 || unhealthyCount === 0
        ? 'HEALTHY'
        : unhealthyCount === diagnostics.length
          ? 'FAILED'
          : 'DEGRADED';

    return {
      overall,
      connections: diagnostics,
    };
  }

  // ─── Marketing Integrations (GA4 & Search Console) ───

  private mapMarketingIntegration(row: MarketingIntegration): MarketingIntegrationItem {
    return {
      id: row.id,
      provider: row.provider,
      label: row.label,
      mode: row.mode,
      status: row.status,
      externalPropertyId: row.externalPropertyId,
      hasCredentials: Boolean(row.encryptedCredentials),
      grantedScopes: extractScopes(row.grantedScopes),
      lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
      lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
      lastError: row.lastError,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async ensureDefaultMarketingIntegrations(): Promise<MarketingIntegration[]> {
    const existing = await this.repo.listMarketingIntegrations();
    const byProvider = new Set(existing.map((r) => r.provider));
    const defaultMode: DbMode =
      this.envConfig?.MODE === 'live'
        ? 'LIVE'
        : this.envConfig?.MODE === 'sandbox'
          ? 'SANDBOX'
          : 'DEMO';

    if (!byProvider.has('GA4')) {
      await this.repo.upsertMarketingIntegration({
        provider: 'GA4',
        label: 'Google Analytics 4',
        mode: defaultMode,
        status: defaultMode === 'DEMO' ? 'HEALTHY' : 'PENDING',
        externalPropertyId:
          this.envConfig?.GA4_PROPERTY_ID ?? (defaultMode === 'DEMO' ? '334455667' : null),
        grantedScopes:
          defaultMode === 'DEMO' ? ['https://www.googleapis.com/auth/analytics.readonly'] : null,
      });
    }

    if (!byProvider.has('GSC')) {
      await this.repo.upsertMarketingIntegration({
        provider: 'GSC',
        label: 'Google Search Console',
        mode: defaultMode,
        status: defaultMode === 'DEMO' ? 'HEALTHY' : 'PENDING',
        externalPropertyId:
          this.envConfig?.GSC_SITE_URL ??
          (defaultMode === 'DEMO' ? 'https://www.globalbrand.com.bd/' : null),
        grantedScopes:
          defaultMode === 'DEMO' ? ['https://www.googleapis.com/auth/webmasters.readonly'] : null,
      });
    }

    return this.repo.listMarketingIntegrations();
  }

  async listMarketingIntegrations(): Promise<MarketingIntegrationsListResponse> {
    const rows = await this.ensureDefaultMarketingIntegrations();
    return {
      data: rows.map((r) => this.mapMarketingIntegration(r)),
    };
  }

  async upsertMarketingIntegration(
    provider: MarketingProvider,
    body: UpsertMarketingIntegrationRequest,
    ctx: RequestContext,
  ): Promise<MarketingIntegrationItem> {
    const existing = await this.repo.findMarketingIntegration(provider);
    const defaultLabel =
      provider === 'GA4' ? 'Google Analytics 4' : 'Google Search Console';
    const nextMode: DbMode =
      body.mode ??
      (existing?.mode as DbMode | undefined) ??
      (this.envConfig?.MODE.toUpperCase() as DbMode | undefined) ??
      'DEMO';
    const nextProperty =
      body.externalPropertyId ?? existing?.externalPropertyId ?? null;

    let encryptedCredentials: string | null | undefined = undefined;
    if (body.credentials) {
      const validated = MarketingOAuthCredentialsSchema.parse(body.credentials);
      encryptedCredentials = this.tokenVault.encryptJson(validated).encryptedCredentials;
    }

    const nextStatus =
      nextMode === 'DEMO'
        ? 'HEALTHY'
        : existing?.status === 'HEALTHY' && !body.credentials &&
            existing.mode === nextMode && existing.externalPropertyId === nextProperty
          ? 'HEALTHY'
          : 'PENDING';

    const saved = await this.repo.upsertMarketingIntegration({
      provider,
      label: body.label ?? existing?.label ?? defaultLabel,
      mode: nextMode,
      status: nextStatus,
      externalPropertyId: nextProperty,
      encryptedCredentials,
    });

    const mapped = this.mapMarketingIntegration(saved);
    await this.auditService.record({
      requestId: ctx.requestId,
      actor: ctx.actor,
      actorUserId: ctx.actorUserId ?? null,
      action: 'marketing_integration.upsert',
      entityType: 'MARKETING_INTEGRATION',
      entityId: saved.id,
      platform: 'GOOGLE',
      mode: saved.mode as DbMode,
      outcome: 'SUCCESS',
      after: {
        provider: mapped.provider,
        label: mapped.label,
        mode: mapped.mode,
        externalPropertyId: mapped.externalPropertyId,
        hasCredentials: mapped.hasCredentials,
      },
    });

    return mapped;
  }

  async resolveMarketingConfig(provider: MarketingProvider): Promise<{
    mode: DbMode;
    externalPropertyId: string | null;
    credentials: MarketingOAuthCredentials | null;
  }> {
    const row = await this.repo.findMarketingIntegration(provider);
    const mode: DbMode =
      (row?.mode as DbMode | undefined) ??
      (this.envConfig?.MODE.toUpperCase() as DbMode | undefined) ??
      'DEMO';

    const externalPropertyId =
      row?.externalPropertyId ??
      (provider === 'GA4' ? this.envConfig?.GA4_PROPERTY_ID : this.envConfig?.GSC_SITE_URL) ??
      null;

    if (row?.encryptedCredentials) {
      const decrypted = this.tokenVault.decryptJson<Record<string, unknown>>(
        row.encryptedCredentials,
      );
      const parsed = MarketingOAuthCredentialsSchema.safeParse(decrypted);
      if (!parsed.success) {
        throw new ConnectionUnavailableError(
          `Stored OAuth credentials for ${provider} integration are invalid or corrupted.`,
        );
      }
      return { mode, externalPropertyId, credentials: parsed.data };
    }

    const clientId =
      (provider === 'GA4' ? this.envConfig?.GA4_CLIENT_ID : this.envConfig?.GSC_CLIENT_ID) ??
      this.envConfig?.GOOGLE_ADS_CLIENT_ID;
    const clientSecret =
      (provider === 'GA4' ? this.envConfig?.GA4_CLIENT_SECRET : this.envConfig?.GSC_CLIENT_SECRET) ??
      this.envConfig?.GOOGLE_ADS_CLIENT_SECRET;
    const refreshToken =
      (provider === 'GA4'
        ? this.envConfig?.GA4_REFRESH_TOKEN
        : this.envConfig?.GSC_REFRESH_TOKEN) ?? this.envConfig?.GOOGLE_ADS_REFRESH_TOKEN;

    const credentials =
      clientId && clientSecret && refreshToken
        ? { clientId, clientSecret, refreshToken }
        : null;

    return { mode, externalPropertyId, credentials };
  }

  async testMarketingIntegration(
    provider: MarketingProvider,
  ): Promise<MarketingConnectionDiagnostic> {
    await this.ensureDefaultMarketingIntegrations();
    const resolved = await this.resolveMarketingConfig(provider);
    const now = new Date();

    if (resolved.mode === 'DEMO') {
      const scopes =
        provider === 'GA4'
          ? ['https://www.googleapis.com/auth/analytics.readonly']
          : ['https://www.googleapis.com/auth/webmasters.readonly'];
      const propId =
        resolved.externalPropertyId ??
        (provider === 'GA4' ? '334455667' : 'https://www.globalbrand.com.bd/');

      await this.repo.updateMarketingIntegrationDiagnostics(provider, {
        status: 'HEALTHY',
        grantedScopes: scopes,
        lastCheckedAt: now,
        lastError: null,
      });

      return {
        provider,
        ok: true,
        mode: 'DEMO',
        status: 'HEALTHY',
        externalPropertyId: propId,
        grantedScopes: scopes,
        tokenExpiresAt: null,
        checkedAt: now.toISOString(),
        lastError: null,
        whatToFix: [],
      };
    }

    if (!resolved.externalPropertyId || !resolved.credentials || !this.marketingSources) {
      const missingErr =
        provider === 'GA4'
          ? 'Missing GA4 Property ID or OAuth2 credentials (Client ID, Client Secret, Refresh Token).'
          : 'Missing Search Console Site URL or OAuth2 credentials.';
      await this.repo.updateMarketingIntegrationDiagnostics(provider, {
        status: 'FAILED',
        grantedScopes: [],
        lastCheckedAt: now,
        lastError: missingErr,
      });
      return {
        provider,
        ok: false,
        mode: resolved.mode,
        status: 'FAILED',
        externalPropertyId: resolved.externalPropertyId,
        grantedScopes: [],
        tokenExpiresAt: null,
        checkedAt: now.toISOString(),
        lastError: missingErr,
        whatToFix: [
          provider === 'GA4'
            ? 'Configure GA4 Property ID and Google OAuth credentials with analytics.readonly scope.'
            : 'Configure Search Console Site URL and Google OAuth credentials with webmasters.readonly scope.',
        ],
      };
    }

    const report =
      provider === 'GA4'
        ? await this.marketingSources
            .createGa4Source(
              {
                ...resolved.credentials,
                propertyId: resolved.externalPropertyId,
              },
              resolved.mode,
            )
            .checkConnection(resolved.externalPropertyId)
        : await this.marketingSources
            .createGscSource(
              {
                ...resolved.credentials,
                siteUrl: resolved.externalPropertyId,
              },
              resolved.mode,
            )
            .checkConnection(resolved.externalPropertyId);

    await this.repo.updateMarketingIntegrationDiagnostics(provider, {
      status: report.status,
      grantedScopes: report.grantedScopes,
      lastCheckedAt: now,
      lastError: report.lastError,
    });

    return {
      provider,
      ok: report.ok,
      mode: resolved.mode,
      status: report.status,
      externalPropertyId: report.externalPropertyId,
      grantedScopes: report.grantedScopes,
      tokenExpiresAt: report.tokenExpiresAt,
      checkedAt: now.toISOString(),
      lastError: report.lastError,
      whatToFix: report.whatToFix,
    };
  }
}
