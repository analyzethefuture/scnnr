export interface EncryptedPayload {
  iv: string; // base64
  ciphertext: string; // base64
  algorithm: 'AES-GCM-256';
  createdAt: string;
}

const KEY_STORAGE_NAME = 'smartreceipt_local_aes_key_v1';

function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getOrCreateLocalKey(): Promise<CryptoKey> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }

  const stored = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY_STORAGE_NAME) : null;
  if (stored) {
    try {
      const jwk = JSON.parse(stored) as JsonWebKey;
      return await crypto.subtle.importKey('jwk', jwk, { name: 'AES-GCM', length: 256 }, true, [
        'encrypt',
        'decrypt',
      ]);
    } catch {
      // Fall through to regenerate if corrupted
    }
  }

  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  if (typeof localStorage !== 'undefined') {
    const exported = await crypto.subtle.exportKey('jwk', key);
    localStorage.setItem(KEY_STORAGE_NAME, JSON.stringify(exported));
  }
  return key;
}

export async function encryptText(plaintext: string): Promise<EncryptedPayload> {
  const key = await getOrCreateLocalKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return {
    iv: bufferToBase64(iv.buffer),
    ciphertext: bufferToBase64(cipherBuffer),
    algorithm: 'AES-GCM-256',
    createdAt: new Date().toISOString(),
  };
}

export async function decryptText(payload: EncryptedPayload): Promise<string> {
  const key = await getOrCreateLocalKey();
  const iv = base64ToUint8Array(payload.iv);
  const cipherBytes = base64ToUint8Array(payload.ciphertext);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipherBytes as BufferSource
  );
  return new TextDecoder().decode(plainBuffer);
}

export async function computeSha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic FNV-1a hash for non-WebCrypto test runtimes
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv_${(hash >>> 0).toString(16)}`;
}

export function clearLocalEncryptionKey(): void {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(KEY_STORAGE_NAME);
  }
}
