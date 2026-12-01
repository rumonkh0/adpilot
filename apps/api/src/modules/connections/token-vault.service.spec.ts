import { randomBytes } from 'crypto';
import { validateEnvConfig } from '../../common/config/env.config';
import { ValidationError } from '../../common/errors/adpilot.error';
import { TokenVaultService } from './token-vault.service';

describe('TokenVaultService (AES-256-GCM)', () => {
  const validKey = randomBytes(32).toString('base64');

  it('encrypts and decrypts credentials round-trip with unique IVs per call', () => {
    const vault = new TokenVaultService(validateEnvConfig({ ENCRYPTION_KEY: validKey }));
    const secret = {
      appId: 'app-123',
      appSecret: 'super-secret',
      systemUserToken: 'EAA_TOKEN_XYZ',
      adAccountId: 'act_999',
    };

    const enc1 = vault.encryptJson(secret);
    const enc2 = vault.encryptJson(secret);

    expect(enc1.keyVersion).toBe(1);
    expect(enc1.encryptedCredentials).not.toContain('super-secret');
    expect(enc1.encryptedCredentials).not.toContain('EAA_TOKEN_XYZ');
    expect(enc1.encryptedCredentials).not.toBe(enc2.encryptedCredentials); // unique IV

    const dec1 = vault.decryptJson<typeof secret>(enc1.encryptedCredentials);
    const dec2 = vault.decryptJson<typeof secret>(enc2.encryptedCredentials);
    expect(dec1).toEqual(secret);
    expect(dec2).toEqual(secret);
  });

  it('detects tampered ciphertext via GCM authentication tag', () => {
    const vault = new TokenVaultService(validateEnvConfig({ ENCRYPTION_KEY: validKey }));
    const { encryptedCredentials } = vault.encryptJson({ token: 'abc123' });

    const parts = encryptedCredentials.split(':');
    const tamperedCipher = Buffer.from(parts[3]!, 'base64');
    tamperedCipher[0] = (tamperedCipher[0] ?? 0) ^ 0xff;
    parts[3] = tamperedCipher.toString('base64');

    expect(() => vault.decryptJson(parts.join(':'))).toThrow(ValidationError);
  });

  it('rejects missing or invalid-length ENCRYPTION_KEY', () => {
    const noKeyVault = new TokenVaultService(validateEnvConfig({}));
    expect(() => noKeyVault.encryptJson({ a: 1 })).toThrow(ValidationError);

    const shortKeyVault = new TokenVaultService(
      validateEnvConfig({ ENCRYPTION_KEY: Buffer.from('too-short').toString('base64') }),
    );
    expect(() => shortKeyVault.encryptJson({ a: 1 })).toThrow(ValidationError);
  });
});
