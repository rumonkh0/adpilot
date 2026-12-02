import { UserRole, UserRoleSchema } from '@adpilot/shared';
import { createHmac, timingSafeEqual } from 'crypto';
import { z } from 'zod';
import { AuthError } from '../errors/adpilot.error';

const JwtHeaderSchema = z.object({
  alg: z.literal('HS256'),
  typ: z.literal('JWT'),
});

const JwtPayloadSchema = z.object({
  sub: z.string().uuid(),
  sid: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1),
  role: UserRoleSchema,
  iat: z.number().int(),
  exp: z.number().int(),
});

export type JwtAccessClaims = z.infer<typeof JwtPayloadSchema>;

export interface SignJwtInput {
  readonly userId: string;
  readonly sessionId: string;
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
}

export function signAccessJwt(
  input: SignJwtInput,
  secret: Buffer,
  ttlSeconds: number,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): { token: string; expiresInSeconds: number } {
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' }), 'utf8').toString(
    'base64url',
  );

  const payload: JwtAccessClaims = {
    sub: input.userId,
    sid: input.sessionId,
    email: input.email,
    name: input.name,
    role: input.role,
    iat: nowEpochSeconds,
    exp: nowEpochSeconds + ttlSeconds,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');

  const signingInput = `${headerB64}.${payloadB64}`;
  const sigB64 = createHmac('sha256', secret).update(signingInput).digest('base64url');

  return {
    token: `${signingInput}.${sigB64}`,
    expiresInSeconds: ttlSeconds,
  };
}

export function verifyAccessJwt(
  token: string,
  secret: Buffer,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): JwtAccessClaims {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AuthError('Malformed authentication token.');
  }

  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) {
    throw new AuthError('Malformed authentication token.');
  }

  const signingInput = `${headerB64}.${payloadB64}`;
  const expectedSig = createHmac('sha256', secret).update(signingInput).digest();

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(sigB64, 'base64url');
  } catch {
    throw new AuthError('Invalid authentication token signature.');
  }

  if (providedSig.length !== expectedSig.length || !timingSafeEqual(providedSig, expectedSig)) {
    throw new AuthError('Invalid authentication token signature.');
  }

  let parsedHeader: unknown;
  let parsedPayload: unknown;
  try {
    parsedHeader = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    parsedPayload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    throw new AuthError('Corrupted authentication token payload.');
  }

  const headerResult = JwtHeaderSchema.safeParse(parsedHeader);
  if (!headerResult.success) {
    throw new AuthError('Unsupported authentication token header.');
  }

  const payloadResult = JwtPayloadSchema.safeParse(parsedPayload);
  if (!payloadResult.success) {
    throw new AuthError('Invalid authentication token claims.');
  }

  if (payloadResult.data.exp <= nowEpochSeconds) {
    throw new AuthError('Authentication token has expired.');
  }

  return payloadResult.data;
}
