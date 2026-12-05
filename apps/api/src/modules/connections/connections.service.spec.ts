import { randomBytes } from 'crypto';
import { Connection } from '@prisma/client';
import { AdapterFactory } from '../../adapters/adapter.factory';
import { validateEnvConfig } from '../../common/config/env.config';
import { ConnectionUnavailableError } from '../../common/errors/adpilot.error';
import { AuditService } from '../audit/audit.service';
import { ConnectionsRepository } from './connections.repository';
import { ConnectionsService } from './connections.service';
import { TokenVaultService } from './token-vault.service';

function makeConnection(overrides: Partial<Connection>): Connection {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    platform: 'GOOGLE',
    label: 'Test Connection',
    mode: 'SANDBOX',
    status: 'PENDING',
    encryptedCredentials: null,
    keyVersion: 1,
    accessLevel: null,
    grantedScopes: null,
    lastCheckedAt: null,
    lastError: null,
    tokenExpiresAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides,
  };
}

describe('ConnectionsService.resolveCredentials', () => {
  const validKey = randomBytes(32).toString('base64');
  let vault: TokenVaultService;
  let service: ConnectionsService;

  beforeEach(() => {
    vault = new TokenVaultService(validateEnvConfig({ ENCRYPTION_KEY: validKey }));
    service = new ConnectionsService(
      {} as ConnectionsRepository,
      vault,
      {} as AdapterFactory,
      {} as AuditService,
    );
  });

  it('returns undefined for DEMO mode or missing encryptedCredentials', () => {
    const encrypted = vault.encryptJson({
      clientId: 'cid',
      clientSecret: 'csec',
      refreshToken: 'rtok',
      developerToken: 'dtok',
      customerId: '123-456-7890',
    }).encryptedCredentials;

    expect(
      service.resolveCredentials(makeConnection({ mode: 'DEMO', encryptedCredentials: encrypted })),
    ).toBeUndefined();
    expect(
      service.resolveCredentials(makeConnection({ mode: 'LIVE', encryptedCredentials: null })),
    ).toBeUndefined();
  });

  it('returns validated Google and Meta credentials when encrypted payload matches schema', () => {
    const googleCreds = {
      clientId: 'cid',
      clientSecret: 'csec',
      refreshToken: 'rtok',
      developerToken: 'dtok',
      customerId: '123-456-7890',
    };
    const metaCreds = {
      appId: 'app_1',
      appSecret: 'app_sec',
      systemUserToken: 'EAA_TEST',
      adAccountId: 'act_123',
    };

    const gEnc = vault.encryptJson(googleCreds).encryptedCredentials;
    const mEnc = vault.encryptJson(metaCreds).encryptedCredentials;

    expect(
      service.resolveCredentials(
        makeConnection({ platform: 'GOOGLE', mode: 'LIVE', encryptedCredentials: gEnc }),
      ),
    ).toEqual(googleCreds);
    expect(
      service.resolveCredentials(
        makeConnection({ platform: 'META', mode: 'SANDBOX', encryptedCredentials: mEnc }),
      ),
    ).toEqual(metaCreds);
  });

  it('throws ConnectionUnavailableError without leaking secrets when decrypted credentials are invalid', () => {
    const secretVal = 'TOP_SECRET_SHOULD_NOT_LEAK';
    const corruptedEnc = vault.encryptJson({
      appId: 'only-app-id',
      systemUserToken: secretVal,
    }).encryptedCredentials;

    const conn = makeConnection({
      platform: 'META',
      mode: 'SANDBOX',
      label: 'Corrupted Meta',
      encryptedCredentials: corruptedEnc,
    });

    let caught: unknown;
    try {
      service.resolveCredentials(conn);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ConnectionUnavailableError);
    const serialized = JSON.stringify(caught);
    expect(serialized).not.toContain(secretVal);
    expect((caught as ConnectionUnavailableError).message).toContain('invalid or corrupted');
  });

  it('allows .env-backed SANDBOX connection creation and reports token_valid=true in getHealthDiagnostics', async () => {
    const envCfg = validateEnvConfig({
      ENCRYPTION_KEY: validKey,
      GOOGLE_ADS_CLIENT_ID: 'env-cid',
      GOOGLE_ADS_CLIENT_SECRET: 'env-csec',
      GOOGLE_ADS_REFRESH_TOKEN: 'env-rtok',
      GOOGLE_ADS_DEVELOPER_TOKEN: 'env-dtok',
      GOOGLE_ADS_CUSTOMER_ID: '1234567890',
    });
    const createdRow = {
      ...makeConnection({ platform: 'GOOGLE', mode: 'SANDBOX', status: 'PENDING' }),
      adAccounts: [],
      syncRuns: [],
    };
    const mockRepo = {
      create: jest.fn().mockResolvedValue(createdRow),
      listAllWithAccounts: jest.fn().mockResolvedValue([createdRow]),
    } as unknown as ConnectionsRepository;
    const mockAudit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    const envService = new ConnectionsService(
      mockRepo,
      new TokenVaultService(envCfg),
      {} as AdapterFactory,
      mockAudit,
      envCfg,
    );

    const created = await envService.createConnection(
      { platform: 'GOOGLE', mode: 'SANDBOX', label: 'Env-backed Google' },
      { requestId: 'req-1', actor: 'test', actorUserId: null },
    );
    expect(created.status).toBe('PENDING');

    const health = await envService.getHealthDiagnostics();
    const tokenCheck = health.connections[0]?.checks.find((c) => c.name === 'token_valid');
    expect(tokenCheck?.ok).toBe(true);
  });
});
