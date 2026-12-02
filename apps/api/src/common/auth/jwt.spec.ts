import { randomBytes, randomUUID } from 'crypto';
import { signAccessJwt, verifyAccessJwt } from './jwt';

describe('jwt access tokens (HS256)', () => {
  const secret = randomBytes(32);

  it('signs and verifies valid HS256 access tokens', () => {
    const userId = randomUUID();
    const sessionId = randomUUID();
    const now = 1_800_000_000;

    const { token, expiresInSeconds } = signAccessJwt(
      {
        userId,
        sessionId,
        email: 'admin@globalbrand.com.bd',
        name: 'Admin User',
        role: 'ADMIN',
      },
      secret,
      900,
      now,
    );

    expect(expiresInSeconds).toBe(900);
    const claims = verifyAccessJwt(token, secret, now + 60);
    expect(claims.sub).toBe(userId);
    expect(claims.sid).toBe(sessionId);
    expect(claims.email).toBe('admin@globalbrand.com.bd');
    expect(claims.role).toBe('ADMIN');
  });

  it('rejects expired tokens, wrong secrets, and tampered payloads', () => {
    const now = 1_800_000_000;
    const { token } = signAccessJwt(
      {
        userId: randomUUID(),
        sessionId: randomUUID(),
        email: 'admin@globalbrand.com.bd',
        name: 'Admin User',
        role: 'ADMIN',
      },
      secret,
      60,
      now,
    );

    expect(() => verifyAccessJwt(token, secret, now + 60)).toThrow('expired');
    expect(() => verifyAccessJwt(token, randomBytes(32), now + 10)).toThrow('signature');

    const parts = token.split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: randomUUID(), sid: randomUUID(), email: 'x@y.com', name: 'X', role: 'ADMIN', iat: now, exp: now + 9999 }),
      'utf8',
    ).toString('base64url');
    expect(() => verifyAccessJwt(`${parts[0]}.${tamperedPayload}.${parts[2]}`, secret, now)).toThrow(
      'signature',
    );
  });
});
