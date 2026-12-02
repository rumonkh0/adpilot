import { hashPassword, verifyPassword } from './password-hash';

describe('password-hash (scrypt)', () => {
  it('hashes and verifies matching passwords with distinct random salts', async () => {
    const hash1 = await hashPassword('GlobalBrandAdmin123');
    const hash2 = await hashPassword('GlobalBrandAdmin123');

    expect(hash1).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(hash1).not.toBe(hash2);
    await expect(verifyPassword('GlobalBrandAdmin123', hash1)).resolves.toBe(true);
    await expect(verifyPassword('GlobalBrandAdmin123', hash2)).resolves.toBe(true);
    await expect(verifyPassword('WrongPassword123', hash1)).resolves.toBe(false);
  });

  it('rejects malformed or out-of-range hash envelopes safely', async () => {
    await expect(verifyPassword('GlobalBrandAdmin123', 'not-a-valid-hash')).resolves.toBe(false);
    await expect(
      verifyPassword('GlobalBrandAdmin123', 'scrypt$999999$8$1$YWJj$ZGVm'),
    ).resolves.toBe(false);
  });
});
