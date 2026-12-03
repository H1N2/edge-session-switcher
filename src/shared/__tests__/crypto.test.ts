import { describe, expect, it } from 'vitest';
import {
  bytesToBase64,
  createVerifier,
  decryptJson,
  deriveRawKeyBytes,
  encryptJson,
  generateSalt,
  importAesKey,
  importAesKeyFromBase64,
  verifyKey,
} from '../crypto';

describe('crypto module (PBKDF2 + AES-256-GCM)', () => {
  it('encrypts and decrypts payloads round-trip with distinct IVs', async () => {
    const salt = generateSalt();
    const rawKey = await deriveRawKeyBytes('correct-horse-battery', salt, 10_000);
    const key = await importAesKey(rawKey);
    const payload = {
      cookies: [{ name: 'sid', value: 'secret-token-value' }],
      localStorage: { theme: 'dark' },
    };

    const blobA = await encryptJson(key, payload);
    const blobB = await encryptJson(key, payload);

    expect(blobA.iv).not.toBe(blobB.iv);
    expect(blobA.ciphertext).not.toBe(blobB.ciphertext);
    expect(blobA.ciphertext).not.toContain('secret-token-value');

    const restored = await decryptJson<typeof payload>(key, blobA);
    expect(restored).toEqual(payload);
  });

  it('rejects wrong password during verification and decryption', async () => {
    const salt = generateSalt();
    const rightKey = await importAesKey(
      await deriveRawKeyBytes('my-master-pass', salt, 10_000),
    );
    const wrongKey = await importAesKey(
      await deriveRawKeyBytes('wrong-pass', salt, 10_000),
    );

    const verifier = await createVerifier(rightKey);
    expect(await verifyKey(rightKey, verifier)).toBe(true);
    expect(await verifyKey(wrongKey, verifier)).toBe(false);

    const blob = await encryptJson(rightKey, { secret: 'abc' });
    await expect(decryptJson(wrongKey, blob)).rejects.toThrow();
  });

  it('restores identical CryptoKey from base64 session raw key', async () => {
    const salt = generateSalt();
    const rawKey = await deriveRawKeyBytes('session-key-test', salt, 10_000);
    const keyA = await importAesKey(rawKey);
    const keyB = await importAesKeyFromBase64(bytesToBase64(rawKey));

    const blob = await encryptJson(keyA, { hello: 'world' });
    expect(await decryptJson(keyB, blob)).toEqual({ hello: 'world' });
  });
});
