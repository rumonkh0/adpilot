import { UserRole } from '@adpilot/shared';
import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'requiredRoles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
