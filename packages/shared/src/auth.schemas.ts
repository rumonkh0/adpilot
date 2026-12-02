import { z } from 'zod';

export const UserRoleSchema = z.enum(['ADMIN']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const AuthTypeSchema = z.enum(['USER_JWT', 'STATIC_API_TOKEN']);
export type AuthType = z.infer<typeof AuthTypeSchema>;

export const PasswordStringSchema = z
  .string()
  .min(12, 'Password must be at least 12 characters long.')
  .max(128, 'Password must be at most 128 characters long.')
  .refine((val) => /[a-z]/.test(val), 'Password must include at least one lowercase letter.')
  .refine((val) => /[A-Z]/.test(val), 'Password must include at least one uppercase letter.')
  .refine((val) => /\d/.test(val), 'Password must include at least one digit.');

export const UserProfileSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: UserRoleSchema,
  isActive: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthStatusResponseSchema = z.object({
  initialized: z.boolean(),
  staticApiTokenEnabled: z.boolean(),
  rolesSupported: z.array(UserRoleSchema),
});
export type AuthStatusResponse = z.infer<typeof AuthStatusResponseSchema>;

export const SetupAdminRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(1).max(120),
  password: PasswordStringSchema,
});
export type SetupAdminRequest = z.infer<typeof SetupAdminRequestSchema>;

export const LoginRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const RefreshTokenRequestSchema = z.object({
  refreshToken: z.string().min(16).max(512),
});
export type RefreshTokenRequest = z.infer<typeof RefreshTokenRequestSchema>;

export const LogoutRequestSchema = z.object({
  refreshToken: z.string().min(16).max(512).optional(),
  allSessions: z.boolean().default(false),
});
export type LogoutRequest = z.infer<typeof LogoutRequestSchema>;

export const LogoutResponseSchema = z.object({
  revokedCount: z.number().int().min(0),
});
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;

export const ChangePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: PasswordStringSchema,
});
export type ChangePasswordRequest = z.infer<typeof ChangePasswordRequestSchema>;

export const ChangePasswordResponseSchema = z.object({
  updated: z.boolean(),
});
export type ChangePasswordResponse = z.infer<typeof ChangePasswordResponseSchema>;

export const AuthTokenResponseSchema = z.object({
  tokenType: z.literal('Bearer'),
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresInSeconds: z.number().int().positive(),
  user: UserProfileSchema,
});
export type AuthTokenResponse = z.infer<typeof AuthTokenResponseSchema>;

export const AuthMeResponseSchema = z.object({
  authType: AuthTypeSchema,
  actor: z.string(),
  role: UserRoleSchema,
  user: UserProfileSchema.nullable(),
  sessionId: z.string().uuid().nullable(),
  activeSessionsCount: z.number().int().min(0),
});
export type AuthMeResponse = z.infer<typeof AuthMeResponseSchema>;

export const AuthSessionItemSchema = z.object({
  id: z.string().uuid(),
  userAgent: z.string().nullable(),
  ipAddress: z.string().nullable(),
  createdAt: z.string(),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  isCurrent: z.boolean(),
});
export type AuthSessionItem = z.infer<typeof AuthSessionItemSchema>;

export const AuthSessionsListResponseSchema = z.object({
  data: z.array(AuthSessionItemSchema),
});
export type AuthSessionsListResponse = z.infer<typeof AuthSessionsListResponseSchema>;

export const CreateUserRequestSchema = z.object({
  email: z.string().trim().email().max(255),
  name: z.string().trim().min(1).max(120),
  password: PasswordStringSchema,
  role: UserRoleSchema.default('ADMIN'),
});
export type CreateUserRequest = z.infer<typeof CreateUserRequestSchema>;

export const UpdateUserRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    isActive: z.boolean().optional(),
    role: UserRoleSchema.optional(),
  })
  .refine(
    (data) => data.name !== undefined || data.isActive !== undefined || data.role !== undefined,
    { message: 'At least one field (name, isActive, or role) must be provided.' },
  );
export type UpdateUserRequest = z.infer<typeof UpdateUserRequestSchema>;

export const UsersListResponseSchema = z.object({
  data: z.array(UserProfileSchema),
});
export type UsersListResponse = z.infer<typeof UsersListResponseSchema>;
