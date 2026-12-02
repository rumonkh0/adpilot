import { AuthType, UserRole } from '@adpilot/shared';

export interface AuthContext {
  readonly authType: AuthType;
  readonly userId: string | null;
  readonly email: string | null;
  readonly name: string | null;
  readonly role: UserRole;
  readonly sessionId: string | null;
}
