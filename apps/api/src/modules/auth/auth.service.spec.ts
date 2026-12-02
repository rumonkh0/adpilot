import { randomUUID } from 'crypto';
import { validateEnvConfig } from '../../common/config/env.config';
import { AuthError, ValidationError } from '../../common/errors/adpilot.error';
import { AuditService } from '../audit/audit.service';
import { AuthRepository } from './auth.repository';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  it('bootstraps initial ADMIN user from env on module init when configured', async () => {
    const createdId = randomUUID();
    const createInitialAdminOnce = jest.fn().mockResolvedValue({
      id: createdId,
      email: 'owner@globalbrand.com.bd',
      name: 'Owner Admin',
      role: 'ADMIN',
      isActive: true,
      passwordHash: 'scrypt$...',
      lastLoginAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const repo = { createInitialAdminOnce } as unknown as AuthRepository;
    const recordAudit = jest.fn().mockResolvedValue({});
    const auditService = { record: recordAudit } as unknown as AuditService;

    const envCfg = validateEnvConfig({
      MODE: 'demo',
      ADMIN_EMAIL: 'owner@globalbrand.com.bd',
      ADMIN_PASSWORD: 'StrongPassword123',
      ADMIN_NAME: 'Owner Admin',
    });

    const prevSkip = process.env['SKIP_PRISMA_AUTO_CONNECT'];
    delete process.env['SKIP_PRISMA_AUTO_CONNECT'];
    try {
      const svc = new AuthService(repo, auditService, envCfg);
      await svc.onModuleInit();
    } finally {
      if (prevSkip !== undefined) {
        process.env['SKIP_PRISMA_AUTO_CONNECT'] = prevSkip;
      }
    }

    expect(createInitialAdminOnce).toHaveBeenCalledTimes(1);
    const callArg = createInitialAdminOnce.mock.calls[0]?.[0] as {
      email: string;
      name: string;
      passwordHash: string;
    };
    expect(callArg.email).toBe('owner@globalbrand.com.bd');
    expect(callArg.name).toBe('Owner Admin');
    expect(callArg.passwordHash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.bootstrap_env',
        actor: 'owner@globalbrand.com.bd',
        actorUserId: createdId,
        outcome: 'SUCCESS',
      }),
    );
  });

  it('prevents deactivating the last active admin account', async () => {
    const adminId = randomUUID();
    const repo = {
      findUserById: jest.fn().mockResolvedValue({
        id: adminId,
        email: 'sole@globalbrand.com.bd',
        name: 'Sole Admin',
        role: 'ADMIN',
        isActive: true,
      }),
      countActiveAdmins: jest.fn().mockResolvedValue(1),
    } as unknown as AuthRepository;
    const auditService = { record: jest.fn() } as unknown as AuditService;
    const svc = new AuthService(repo, auditService, validateEnvConfig({ MODE: 'demo' }));

    await expect(
      svc.updateUser(
        adminId,
        { isActive: false },
        {
          authType: 'STATIC_API_TOKEN',
          userId: null,
          email: null,
          name: null,
          role: 'ADMIN',
          sessionId: null,
        },
        { requestId: 'req-1', actor: 'api-token', actorUserId: null },
      ),
    ).rejects.toThrow(ValidationError);

    await expect(
      svc.setupInitialAdmin(
        { email: 'x@globalbrand.com.bd', name: 'X', password: 'StrongPassword123' },
        undefined,
        { requestId: 'req-2', actor: 'demo-user' },
        { userAgent: null, ipAddress: null },
      ),
    ).rejects.toThrow(AuthError);
  });
});
