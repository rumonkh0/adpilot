import { normalizeAndHashEmail, normalizeAndHashPhone, sha256Hex } from './pii-hash';

describe('PII SHA-256 normalization and hashing', () => {
  it('normalizes and hashes emails without altering pre-hashed SHA-256 digests', () => {
    const h1 = normalizeAndHashEmail('  Alice@Example.COM ');
    const h2 = normalizeAndHashEmail('alice@example.com');
    expect(h1).toBe(h2);
    expect(h1).toHaveLength(64);
    expect(normalizeAndHashEmail(h1)).toBe(h1);
  });

  it('normalizes phone numbers to digits-only before SHA-256 hashing', () => {
    const p1 = normalizeAndHashPhone('+880 (1711) 123-456');
    const p2 = normalizeAndHashPhone('8801711123456');
    expect(p1).toBe(p2);
    expect(p1).toBe(sha256Hex('8801711123456'));
  });
});
