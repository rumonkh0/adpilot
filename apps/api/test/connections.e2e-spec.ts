import { randomBytes, randomUUID } from 'crypto';
import {
  AccountsListResponseSchema,
  ApiErrorResponseSchema,
  ConnectionDiagnosticSchema,
  ConnectionItemSchema,
  ConnectionsListResponseSchema,
  HealthConnectionsResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Connections, Token Vault & Health Diagnostics (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let googleDemoId: string;
  let createdSandboxId: string | null = null;

  const authHeader = 'Bearer test-conn-token';
  const suffix = randomUUID().slice(0, 8);

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-conn-token';
    process.env['ENCRYPTION_KEY'] = randomBytes(32).toString('base64');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    const syncService = app.get(SyncService);

    const { googleConnection, metaConnection } = await syncService.ensureDemoEnvironment();
    googleDemoId = googleConnection.id;

    await prisma.syncRun.updateMany({
      where: {
        connectionId: { in: [googleConnection.id, metaConnection.id] },
        status: 'RUNNING',
      },
      data: { status: 'FAILED', error: 'Cleaned up before connections e2e' },
    });

    await syncService.runSync({ connectionId: googleConnection.id, jobs: ['ACCOUNTS'] });
    await syncService.runSync({ connectionId: metaConnection.id, jobs: ['ACCOUNTS'] });
  });

  afterAll(async () => {
    if (createdSandboxId) {
      await prisma.connection.deleteMany({ where: { id: createdSandboxId } });
    }
    await app.close();
  });

  it('lists connections and accounts without exposing credentials', async () => {
    const connRes = await request(app.getHttpServer())
      .get('/api/v1/connections')
      .set('Authorization', authHeader)
      .expect(200);
    const parsedConns = ConnectionsListResponseSchema.parse(connRes.body);
    expect(parsedConns.data.length).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(connRes.body)).not.toContain('encryptedCredentials');

    const accRes = await request(app.getHttpServer())
      .get('/api/v1/accounts')
      .set('Authorization', authHeader)
      .expect(200);
    const parsedAccs = AccountsListResponseSchema.parse(accRes.body);
    expect(parsedAccs.data.length).toBeGreaterThanOrEqual(2);
  });

  it('encrypts credentials at rest with AES-256-GCM on POST/PATCH /connections and never leaks them in responses or audit_log', async () => {
    // Rejects missing required Meta credential fields
    const badRes = await request(app.getHttpServer())
      .post('/api/v1/connections')
      .set('Authorization', authHeader)
      .send({
        platform: 'META',
        label: `Bad Meta ${suffix}`,
        mode: 'SANDBOX',
        credentials: { appId: 'only-app-id' },
      })
      .expect(400);
    expect(ApiErrorResponseSchema.parse(badRes.body).code).toBe('VALIDATION_ERROR');

    // Valid SANDBOX Meta connection
    const secretToken = `EAA_SUPER_SECRET_${suffix}`;
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/connections')
      .set('Authorization', authHeader)
      .set('X-Actor', 'ops-admin')
      .send({
        platform: 'META',
        label: `Sandbox Meta ${suffix}`,
        mode: 'SANDBOX',
        credentials: {
          appId: 'app_12345',
          appSecret: 'secret_98765',
          systemUserToken: secretToken,
          adAccountId: 'act_55555',
        },
      })
      .expect(201);

    const created = ConnectionItemSchema.parse(createRes.body);
    createdSandboxId = created.id;
    expect(created.hasCredentials).toBe(true);
    expect(JSON.stringify(createRes.body)).not.toContain(secretToken);

    // Check DB row stores AES-256-GCM envelope, not plaintext
    const dbRow = await prisma.connection.findUnique({ where: { id: created.id } });
    expect(dbRow?.encryptedCredentials).toMatch(/^v1:/);
    expect(dbRow?.encryptedCredentials).not.toContain(secretToken);

    // Check audit_log never contains the secret token
    const audits = await prisma.auditLog.findMany({ where: { entityId: created.id } });
    expect(audits).toHaveLength(1);
    expect(JSON.stringify(audits[0])).not.toContain(secretToken);

    // Rotate credentials via PATCH -> ciphertext changes (fresh IV)
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/connections/${created.id}`)
      .set('Authorization', authHeader)
      .send({
        label: `Sandbox Meta Rotated ${suffix}`,
        credentials: {
          appId: 'app_12345',
          appSecret: 'secret_rotated',
          systemUserToken: `${secretToken}_v2`,
          adAccountId: 'act_55555',
        },
      })
      .expect(200);
    expect(ConnectionItemSchema.parse(patchRes.body).label).toContain('Rotated');

    const dbRowAfter = await prisma.connection.findUnique({ where: { id: created.id } });
    expect(dbRowAfter?.encryptedCredentials).not.toBe(dbRow?.encryptedCredentials);
  });

  it('runs POST /connections/:platform/test and reports aggregated diagnostics on GET /health/connections', async () => {
    const testRes = await request(app.getHttpServer())
      .post('/api/v1/connections/GOOGLE/test')
      .set('Authorization', authHeader)
      .send({ connectionId: googleDemoId })
      .expect(200);

    const diag = ConnectionDiagnosticSchema.parse(testRes.body);
    expect(diag.status).toBe('HEALTHY');
    expect(diag.checks.every((c) => c.ok)).toBe(true);

    const healthRes = await request(app.getHttpServer())
      .get('/api/v1/health/connections')
      .set('Authorization', authHeader)
      .expect(200);

    const health = HealthConnectionsResponseSchema.parse(healthRes.body);
    expect(health.overall).toBe('DEGRADED'); // DEMO connections HEALTHY + new SANDBOX PENDING
    const pendingSandbox = health.connections.find((c) => c.connectionId === createdSandboxId);
    expect(pendingSandbox?.status).toBe('PENDING');
    expect(pendingSandbox?.whatToFix.length).toBeGreaterThan(0);
  });
});
