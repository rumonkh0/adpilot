import { UserRole } from '@adpilot/shared';
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthError, PermissionError } from '../errors/adpilot.error';
import { RequestWithContext } from '../request-id/request-id.middleware';
import { IS_PUBLIC_KEY } from './public.decorator';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Partial<RequestWithContext>>();
    if (!req.auth) {
      throw new AuthError('Authentication is required.');
    }

    if (!requiredRoles.includes(req.auth.role)) {
      throw new PermissionError(
        `Role ${req.auth.role} is not authorized for this resource (required: ${requiredRoles.join(', ')}).`,
      );
    }

    return true;
  }
}
