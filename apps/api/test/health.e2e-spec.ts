import { ApiErrorResponseSchema, HealthResponseSchema } from '@adpilot/shared';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';

describe('Health & Foundation (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env['MODE'] = 'demo';
    process.env['API_TOKEN'] = 'test-secret-token';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns 200 ok in demo mode without requiring auth and sets x-request-id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('x-request-id', 'req-health-123')
      .expect(200);

    expect(res.headers['x-request-id']).toBe('req-health-123');
    const parsed = HealthResponseSchema.parse(res.body);
    expect(parsed.status).toBe('ok');
    expect(parsed.mode).toBe('demo');
    expect(parsed.version).toBe('0.1.0');
  });

  it('rejects protected endpoints without Bearer token with 401 AUTH_REQUIRED', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/auth-check')
      .expect(401);

    expect(res.headers['x-request-id']).toBeDefined();
    const err = ApiErrorResponseSchema.parse(res.body);
    expect(err.code).toBe('AUTH_REQUIRED');
    expect(err.requestId).toBe(res.headers['x-request-id']);
  });

  it('allows protected endpoints when valid Bearer token is provided', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health/auth-check')
      .set('Authorization', 'Bearer test-secret-token')
      .expect(200);

    expect(res.body).toEqual({ authenticated: true });
  });
});
