import {
  ApiErrorResponseSchema,
  AuditLogResponseSchema,
  AuthMeResponseSchema,
  AuthSessionsListResponseSchema,
  AuthStatusResponseSchema,
  AuthTokenResponseSchema,
  ChangePasswordResponseSchema,
  DraftDetailSchema,
  DraftSummarySchema,
  LogoutResponseSchema,
  UserProfileSchema,
  UsersListResponseSchema,
} from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SyncService } from '../src/modules/sync/sync.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Authentication, Admin Users, Sessions & Traceability (e2e)', () => {
  jest.setTimeout(30_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let googleAccountId: string;

  const staticToken = 'test-auth-static-token';
  const admin1Email = 'admin1@auth-e2e.globalbrand.test';
  const admin1Pass = 'GlobalBrandAdmin123';
  const admin1NewPass = 'GlobalBrandRotated456';
  const admin2Email = 'admin2@auth-e2e.globalbrand.test';
  const admin2Pass = 'SecondAdminPass123';

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = staticToken;
    process.env['JWT_SECRET'] = 'test-e2e-jwt-signing-secret-minimum-32-chars';
    process.env['AUTH_ALLOW_STATIC_API_TOKEN'] = 'true';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ rawBody: true });
    configureApp(app);
    await app.init();

    prisma = app.get(PrismaService);
    const syncService = app.get(SyncService);

    await prisma.draft.deleteMany({
      where: { createdBy: { endsWith: '@auth-e2e.globalbrand.test' } },
    });
    await prisma.user.deleteMany({
      where: { email: { endsWith: '@auth-e2e.globalbrand.test' } },
    });

    const { googleConnection } = await syncService.ensureDemoEnvironment();
    await syncService.runSync({
      connectionId: googleConnection.id,
      jobs: ['ACCOUNTS'],
    });
    const googleAccount = await prisma.adAccount.findFirst({
      where: { connectionId: googleConnection.id },
    });
    googleAccountId = googleAccount!.id;
  });

  afterAll(async () => {
    await prisma.draft.deleteMany({
      where: { createdBy: { endsWith: '@auth-e2e.globalbrand.test' } },
    });
    await prisma.user.deleteMany({
      where: { email: { endsWith: '@auth-e2e.globalbrand.test' } },
    });
    await app.close();
  });

  it('supports bootstrap setup/login, verified actor attribution, refresh reuse detection, logout, password rotation, user CRUD, and rate limiting', async () => {
    // 1. GET /auth/status is public
    const statusRes = await request(app.getHttpServer()).get('/api/v1/auth/status').expect(200);
    const initialStatus = AuthStatusResponseSchema.parse(statusRes.body);
    expect(initialStatus.rolesSupported).toEqual(['ADMIN']);

    // 2. Setup or create initial test Admin
    let admin1Id: string;
    let accessToken1: string;
    let refreshToken1: string;

    if (!initialStatus.initialized) {
      // Missing token on setup -> 401
      await request(app.getHttpServer())
        .post('/api/v1/auth/setup')
        .send({ email: admin1Email, name: 'Primary Admin', password: admin1Pass })
        .expect(401);

      // Weak password -> 400 VALIDATION_ERROR
      const weakRes = await request(app.getHttpServer())
        .post('/api/v1/auth/setup')
        .set('Authorization', `Bearer ${staticToken}`)
        .send({ email: admin1Email, name: 'Primary Admin', password: 'weak' })
        .expect(400);
      expect(ApiErrorResponseSchema.parse(weakRes.body).code).toBe('VALIDATION_ERROR');

      // Valid one-time setup -> 201
      const setupRes = await request(app.getHttpServer())
        .post('/api/v1/auth/setup')
        .set('Authorization', `Bearer ${staticToken}`)
        .send({ email: admin1Email, name: 'Primary Admin', password: admin1Pass })
        .expect(201);
      const parsedSetup = AuthTokenResponseSchema.parse(setupRes.body);
      admin1Id = parsedSetup.user.id;
      accessToken1 = parsedSetup.accessToken;
      refreshToken1 = parsedSetup.refreshToken;
      expect(parsedSetup.user.email).toBe(admin1Email);
      expect(parsedSetup.user.role).toBe('ADMIN');
    } else {
      const createAdminRes = await request(app.getHttpServer())
        .post('/api/v1/auth/users')
        .set('Authorization', `Bearer ${staticToken}`)
        .send({ email: admin1Email, name: 'Primary Admin', password: admin1Pass })
        .expect(201);
      admin1Id = UserProfileSchema.parse(createAdminRes.body).id;

      const loginInitRes = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: admin1Email, password: admin1Pass })
        .expect(200);
      const parsedInit = AuthTokenResponseSchema.parse(loginInitRes.body);
      accessToken1 = parsedInit.accessToken;
      refreshToken1 = parsedInit.refreshToken;
    }

    // Second setup attempt must always fail with 409 INVALID_STATE
    const secondSetup = await request(app.getHttpServer())
      .post('/api/v1/auth/setup')
      .set('Authorization', `Bearer ${staticToken}`)
      .send({ email: 'another@auth-e2e.globalbrand.test', name: 'Other', password: admin1Pass })
      .expect(409);
    expect(ApiErrorResponseSchema.parse(secondSetup.body).code).toBe('INVALID_STATE');

    // 3. Wrong password returns 401; GET /auth/me inspects JWT vs static token
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin1Email, password: 'WrongPassword999' })
      .expect(401);

    const meJwt = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken1}`)
      .set('X-Actor', 'spoofed-actor-ignored')
      .expect(200);
    const parsedMeJwt = AuthMeResponseSchema.parse(meJwt.body);
    expect(parsedMeJwt.authType).toBe('USER_JWT');
    expect(parsedMeJwt.actor).toBe(admin1Email);
    expect(parsedMeJwt.user?.id).toBe(admin1Id);
    expect(parsedMeJwt.activeSessionsCount).toBeGreaterThanOrEqual(1);

    const meStatic = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${staticToken}`)
      .set('X-Actor', 'ci-script')
      .expect(200);
    const parsedMeStatic = AuthMeResponseSchema.parse(meStatic.body);
    expect(parsedMeStatic.authType).toBe('STATIC_API_TOKEN');
    expect(parsedMeStatic.actor).toBe('ci-script');
    expect(parsedMeStatic.user).toBeNull();

    // 4. Draft + AuditLog enforce verified actor (spoofed X-Actor ignored under USER_JWT)
    const draftRes = await request(app.getHttpServer())
      .post('/api/v1/drafts')
      .set('Authorization', `Bearer ${accessToken1}`)
      .set('X-Actor', 'spoofed-attacker')
      .send({
        accountId: googleAccountId,
        kind: 'BUDGET_CHANGE',
        payload: {
          platform: 'GOOGLE',
          dailyBudgetMicros: '20000000',
          currency: 'USD',
        },
      })
      .expect(201);
    const createdDraft = DraftSummarySchema.parse(draftRes.body);
    expect(createdDraft.createdBy).toBe(admin1Email);
    expect(createdDraft.createdByUserId).toBe(admin1Id);

    const auditDraftRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-log?entityId=${createdDraft.id}`)
      .set('Authorization', `Bearer ${accessToken1}`)
      .expect(200);
    const parsedAuditDraft = AuditLogResponseSchema.parse(auditDraftRes.body);
    expect(parsedAuditDraft.data[0]?.actor).toBe(admin1Email);
    expect(parsedAuditDraft.data[0]?.actorUserId).toBe(admin1Id);

    // 5. Refresh token rotation & replay detection
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken1 })
      .expect(200);
    const refreshed = AuthTokenResponseSchema.parse(refreshRes.body);
    expect(refreshed.refreshToken).not.toBe(refreshToken1);

    // Replaying old refreshToken1 revokes the entire session family
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken1 })
      .expect(401);

    // Access token from that compromised session is immediately rejected
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshed.accessToken}`)
      .expect(401);

    // 6. Fresh login + sessions list + logout revokes current session immediately
    const login2Res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin1Email, password: admin1Pass })
      .expect(200);
    const sessionA = AuthTokenResponseSchema.parse(login2Res.body);

    const login3Res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin1Email, password: admin1Pass })
      .expect(200);
    const sessionB = AuthTokenResponseSchema.parse(login3Res.body);

    const sessionsListRes = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .expect(200);
    const sessionsParsed = AuthSessionsListResponseSchema.parse(sessionsListRes.body);
    expect(sessionsParsed.data.some((s) => s.isCurrent)).toBe(true);

    // 7. Change password revokes sessionB while keeping sessionA active
    const cpRes = await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .send({ currentPassword: admin1Pass, newPassword: admin1NewPass })
      .expect(200);
    expect(ChangePasswordResponseSchema.parse(cpRes.body).updated).toBe(true);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sessionB.accessToken}`)
      .expect(401);

    // Logout sessionA and verify immediate rejection
    const logoutRes = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .send({})
      .expect(200);
    expect(LogoutResponseSchema.parse(logoutRes.body).revokedCount).toBe(1);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sessionA.accessToken}`)
      .expect(401);

    // Login succeeds with new password and fails with old password
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin1Email, password: admin1Pass })
      .expect(401);

    const loginNewRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin1Email, password: admin1NewPass })
      .expect(200);
    const activeAdmin1 = AuthTokenResponseSchema.parse(loginNewRes.body);

    // 8. Admin user CRUD + self-deactivation guard + disabling revokes sessions
    const createUser2Res = await request(app.getHttpServer())
      .post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${activeAdmin1.accessToken}`)
      .send({ email: admin2Email, name: 'Second Admin', password: admin2Pass })
      .expect(201);
    const user2 = UserProfileSchema.parse(createUser2Res.body);
    expect(createUser2Res.body['passwordHash']).toBeUndefined();

    // Duplicate email rejected with 409
    await request(app.getHttpServer())
      .post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${activeAdmin1.accessToken}`)
      .send({ email: admin2Email, name: 'Duplicate', password: admin2Pass })
      .expect(409);

    const usersListRes = await request(app.getHttpServer())
      .get('/api/v1/auth/users')
      .set('Authorization', `Bearer ${activeAdmin1.accessToken}`)
      .expect(200);
    const parsedUsersList = UsersListResponseSchema.parse(usersListRes.body);
    expect(parsedUsersList.data.some((u) => u.id === user2.id)).toBe(true);

    // Self-deactivation blocked
    await request(app.getHttpServer())
      .patch(`/api/v1/auth/users/${admin1Id}`)
      .set('Authorization', `Bearer ${activeAdmin1.accessToken}`)
      .send({ isActive: false })
      .expect(400);

    // Login user2, then deactivate user2 -> user2 token immediately invalidated & login fails
    const user2LoginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin2Email, password: admin2Pass })
      .expect(200);
    const user2Tokens = AuthTokenResponseSchema.parse(user2LoginRes.body);

    const deactivatedRes = await request(app.getHttpServer())
      .patch(`/api/v1/auth/users/${user2.id}`)
      .set('Authorization', `Bearer ${activeAdmin1.accessToken}`)
      .send({ name: 'Second Admin Disabled', isActive: false })
      .expect(200);
    expect(UserProfileSchema.parse(deactivatedRes.body).isActive).toBe(false);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${user2Tokens.accessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: admin2Email, password: admin2Pass })
      .expect(401);

    // Approve & validate DraftDetail still parses with optional userId fields
    const draftGet = await request(app.getHttpServer())
      .get(`/api/v1/drafts/${createdDraft.id}`)
      .set('Authorization', `Bearer ${activeAdmin1.accessToken}`)
      .expect(200);
    expect(DraftDetailSchema.parse(draftGet.body).createdByUserId).toBe(admin1Id);

    // 9. Login brute-force limiter returns 429 after 10 consecutive failures
    const bruteEmail = 'bruteforce@auth-e2e.globalbrand.test';
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: bruteEmail, password: 'WrongPassword123' })
        .expect(401);
    }
    const rateLimitedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: bruteEmail, password: 'WrongPassword123' })
      .expect(429);
    expect(ApiErrorResponseSchema.parse(rateLimitedRes.body).code).toBe('RATE_LIMITED');
  });

  it('rejects static API_TOKEN when AUTH_ALLOW_STATIC_API_TOKEN=false while allowing USER_JWT login', async () => {
    const strictEmail = 'strict@auth-e2e.globalbrand.test';
    const strictPass = 'StrictJwtOnlyPass123';

    await request(app.getHttpServer())
      .post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${staticToken}`)
      .send({ email: strictEmail, name: 'Strict Admin', password: strictPass })
      .expect(201);

    const prevAllow = process.env['AUTH_ALLOW_STATIC_API_TOKEN'];
    process.env['AUTH_ALLOW_STATIC_API_TOKEN'] = 'false';

    let strictApp: INestApplication | undefined;
    try {
      const strictModule: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      strictApp = strictModule.createNestApplication({ rawBody: true });
      configureApp(strictApp);
      await strictApp.init();

      // Static API_TOKEN rejected on protected route
      const staticRejected = await request(strictApp.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${staticToken}`)
        .expect(401);
      expect(ApiErrorResponseSchema.parse(staticRejected.body).code).toBe('AUTH_REQUIRED');

      // Real login + JWT succeeds
      const loginRes = await request(strictApp.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: strictEmail, password: strictPass })
        .expect(200);
      const tokens = AuthTokenResponseSchema.parse(loginRes.body);

      const meRes = await request(strictApp.getHttpServer())
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tokens.accessToken}`)
        .expect(200);
      expect(AuthMeResponseSchema.parse(meRes.body).actor).toBe(strictEmail);
    } finally {
      if (strictApp) {
        await strictApp.close();
      }
      if (prevAllow !== undefined) {
        process.env['AUTH_ALLOW_STATIC_API_TOKEN'] = prevAllow;
      } else {
        delete process.env['AUTH_ALLOW_STATIC_API_TOKEN'];
      }
    }
  });
});
