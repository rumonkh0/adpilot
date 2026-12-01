import { createHash } from 'crypto';

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

export function isAlreadySha256Hex(value: string): boolean {
  return SHA256_HEX_REGEX.test(value.trim().toLowerCase());
}

/**
 * Normalizes (trim + lowercase) and hashes an email address to lowercase SHA-256 hex
 * per Google Customer Match / Enhanced Conversions and Meta Custom Audience / CAPI specs.
 */
export function normalizeAndHashEmail(rawEmail: string): string {
  const trimmed = rawEmail.trim().toLowerCase();
  if (isAlreadySha256Hex(trimmed)) {
    return trimmed;
  }
  return sha256Hex(trimmed);
}

/**
 * Normalizes a phone number to digits-only (E.164 digits without '+' or punctuation)
 * and hashes to lowercase SHA-256 hex.
 */
export function normalizeAndHashPhone(rawPhone: string): string {
  const trimmed = rawPhone.trim().toLowerCase();
  if (isAlreadySha256Hex(trimmed)) {
    return trimmed;
  }
  const digitsOnly = trimmed.replace(/\D+/g, '');
  return sha256Hex(digitsOnly);
}
