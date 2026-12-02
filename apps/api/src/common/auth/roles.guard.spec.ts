import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthError, PermissionError } from '../errors/adpilot.error';
import { RolesGuard } from './roles.guard';

function mockContext(auth?: {
  authType: 'USER_JWT' | 'STATIC_API_TOKEN';
  userId: string | null;
  email: string | null;
  name: string | null;
  role: string;
  sessionId: string | null;
}): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ auth }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  it('allows public routes and routes without @Roles metadata', () => {
    const reflector = {
      getAllAndOverride: jest
        .fn()
        .mockReturnValueOnce(true)
        .mockReturnValueOnce(false)
        .mockReturnValueOnce(undefined),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(mockContext())).toBe(true);
    expect(guard.canActivate(mockContext())).toBe(true);
  });

  it('allows matching ADMIN role and blocks missing auth or mismatched roles', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => {
        if (key === 'isPublic') return false;
        if (key === 'requiredRoles') return ['ADMIN'];
        return undefined;
      }),
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(
      guard.canActivate(
        mockContext({
          authType: 'USER_JWT',
          userId: '11111111-1111-1111-1111-111111111111',
          email: 'admin@globalbrand.com.bd',
          name: 'Admin',
          role: 'ADMIN',
          sessionId: '22222222-2222-2222-2222-222222222222',
        }),
      ),
    ).toBe(true);

    expect(() => guard.canActivate(mockContext(undefined))).toThrow(AuthError);

    expect(() =>
      guard.canActivate(
        mockContext({
          authType: 'USER_JWT',
          userId: '11111111-1111-1111-1111-111111111111',
          email: 'viewer@globalbrand.com.bd',
          name: 'Viewer',
          role: 'VIEWER',
          sessionId: '22222222-2222-2222-2222-222222222222',
        }),
      ),
    ).toThrow(PermissionError);
  });
});
