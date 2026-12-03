import type { EncryptedBlob } from './types';

export const PBKDF2_ITERATIONS = 250_000;
const SALT_BYTE_LENGTH = 16;
const IV_BYTE_LENGTH = 12;
const KEY_BIT_LENGTH = 256;
const VERIFIER_SENTINEL = 'edge-session-switcher:v1:ok';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateSalt(): string {
  const bytes = new Uint8Array(SALT_BYTE_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  return bytesToBase64(bytes);
}

export async function deriveRawKeyBytes(
  password: string,
  saltBase64: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<Uint8Array> {
  if (!password) {
    throw new Error('主密码不能为空。');
  }
  const passwordKey = await globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(encoder.encode(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(base64ToBytes(saltBase64)),
      iterations,
      hash: 'SHA-256',
    },
    passwordKey,
    KEY_BIT_LENGTH,
  );
  return new Uint8Array(derivedBits);
}

export async function importAesKey(rawKeyBytes: Uint8Array): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawKeyBytes),
    { name: 'AES-GCM', length: KEY_BIT_LENGTH },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function importAesKeyFromBase64(
  rawKeyBase64: string,
): Promise<CryptoKey> {
  return importAesKey(base64ToBytes(rawKeyBase64));
}

export async function encryptJson<T>(
  key: CryptoKey,
  value: T,
): Promise<EncryptedBlob> {
  const iv = new Uint8Array(IV_BYTE_LENGTH);
  globalThis.crypto.getRandomValues(iv);
  const plaintext = encoder.encode(JSON.stringify(value));
  const encrypted = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plaintext),
  );
  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptJson<T>(
  key: CryptoKey,
  blob: EncryptedBlob,
): Promise<T> {
  const iv = base64ToBytes(blob.iv);
  const ciphertext = base64ToBytes(blob.ciphertext);
  const decrypted = await globalThis.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext),
  );
  return JSON.parse(decoder.decode(decrypted)) as T;
}

export async function createVerifier(key: CryptoKey): Promise<EncryptedBlob> {
  return encryptJson(key, { sentinel: VERIFIER_SENTINEL });
}

export async function verifyKey(
  key: CryptoKey,
  verifier: EncryptedBlob,
): Promise<boolean> {
  try {
    const result = await decryptJson<{ sentinel?: unknown }>(key, verifier);
    return result.sentinel === VERIFIER_SENTINEL;
  } catch {
    return false;
  }
}
