import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_ENV_CONFIG, AppEnvConfig } from '../../common/config/env.config';
import { ValidationError } from '../../common/errors/adpilot.error';

const AES_ALGORITHM = 'aes-256-gcm';
const IV_LENGTH_BYTES = 12;
const KEY_LENGTH_BYTES = 32;
const CURRENT_KEY_VERSION = 1;

@Injectable()
export class TokenVaultService {
  constructor(@Inject(APP_ENV_CONFIG) private readonly envConfig: AppEnvConfig) {}

  private getKeyBuffer(): Buffer {
    const rawKey = this.envConfig.ENCRYPTION_KEY;
    if (!rawKey) {
      throw new ValidationError(
        'ENCRYPTION_KEY (32-byte base64) is required to encrypt or decrypt platform credentials.',
      );
    }

    const buf = Buffer.from(rawKey, 'base64');
    if (buf.length !== KEY_LENGTH_BYTES) {
      throw new ValidationError(
        `ENCRYPTION_KEY must decode to exactly ${KEY_LENGTH_BYTES} bytes (256 bits); received ${buf.length} bytes.`,
      );
    }
    return buf;
  }

  encryptJson(payload: Record<string, unknown>, keyVersion = CURRENT_KEY_VERSION): {
    encryptedCredentials: string;
    keyVersion: number;
  } {
    const key = this.getKeyBuffer();
    const iv = randomBytes(IV_LENGTH_BYTES);
    const cipher = createCipheriv(AES_ALGORITHM, key, iv);

    const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const envelope = `v${keyVersion}:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
    return {
      encryptedCredentials: envelope,
      keyVersion,
    };
  }

  decryptJson<T extends Record<string, unknown>>(envelope: string): T {
    const parts = envelope.split(':');
    if (parts.length !== 4 || !parts[0]?.startsWith('v')) {
      throw new ValidationError('Encrypted credentials payload is malformed.');
    }

    const [, ivB64, tagB64, cipherB64] = parts;
    if (!ivB64 || !tagB64 || !cipherB64) {
      throw new ValidationError('Encrypted credentials envelope is incomplete.');
    }

    const key = this.getKeyBuffer();
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const ciphertext = Buffer.from(cipherB64, 'base64');

    try {
      const decipher = createDecipheriv(AES_ALGORITHM, key, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      return JSON.parse(decrypted.toString('utf8')) as T;
    } catch {
      throw new ValidationError(
        'Failed to decrypt credentials. Verify ENCRYPTION_KEY matches the key used to encrypt them.',
      );
    }
  }
}
