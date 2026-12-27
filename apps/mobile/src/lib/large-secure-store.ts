// LargeSecureStore (05 §2, §6.1, §7.6; 08 §5.7; ADR 0006): Supabase's pattern for a session too large for
// SecureStore's 2 KB. Each write makes a fresh AES-256 key, kept in SecureStore (the Keychain or Keystore,
// this device only, when unlocked), and stores the AES-GCM ciphertext in AsyncStorage. The AES is
// expo-crypto's, the operating system's own (CryptoKit on iOS), so the stored session is also authenticated.
// Before anything is written, the IdP's provider tokens are dropped: CoUSJ never calls an IdP API.
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AESEncryptionKey,
  AESKeySize,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
} from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/** The part of expo-secure-store this store uses. */
export interface KeyStore {
  getItemAsync(key: string, options?: SecureStore.SecureStoreOptions): Promise<string | null>;
  setItemAsync(key: string, value: string, options?: SecureStore.SecureStoreOptions): Promise<void>;
  deleteItemAsync(key: string, options?: SecureStore.SecureStoreOptions): Promise<void>;
}

/** The part of AsyncStorage this store uses. */
export interface BlobStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** An authenticated cipher: keys and sealed values are base64 text. */
export interface Cipher {
  newKey(): Promise<string>;
  seal(key: string, plaintext: string): Promise<string>;
  open(key: string, sealed: string): Promise<string>;
}

/** AES-256-GCM through expo-crypto (ADR 0006). The sealed text is the IV, the ciphertext and the tag. */
export const aesGcm: Cipher = {
  async newKey() {
    const key = await AESEncryptionKey.generate(AESKeySize.AES256);
    return key.encoded('base64');
  },
  async seal(key, plaintext) {
    const imported = await AESEncryptionKey.import(key, 'base64');
    const sealed = await aesEncryptAsync(new TextEncoder().encode(plaintext), imported);
    return sealed.combined('base64');
  },
  async open(key, sealed) {
    const imported = await AESEncryptionKey.import(key, 'base64');
    // Bytes, not the base64 text: expo-crypto's Android `fromCombined` takes a ByteArray only (iOS takes both),
    // and with text every stored value, the PKCE verifier among them, read back as nothing.
    const combined = Uint8Array.from(atob(sealed), (character) => character.charCodeAt(0));
    const bytes = await aesDecryptAsync(AESSealedData.fromCombined(combined), imported);
    // On Android 8 and 9 expo-crypto 57 hands over 16 zero bytes after the text (fixed in expo-crypto 59). What
    // this store holds is text that never ends in a NUL, so trailing NULs are dropped.
    return new TextDecoder().decode(bytes).replace(/\0+$/, '');
  },
};

const KEYCHAIN: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

/** SecureStore accepts only letters, digits, `.`, `-` and `_` in a key name. */
const keyName = (key: string): string => `lss.${key.replace(/[^\w.-]/g, '_')}`;

/**
 * The stored session without `provider_token` and `provider_refresh_token` (08 §5.7). A value that is not a
 * JSON object, such as the PKCE verifier, is returned as it is.
 */
export function dropProviderTokens(value: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return value;
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return value;
  if (!('provider_token' in parsed) && !('provider_refresh_token' in parsed)) return value;
  const rest: Record<string, unknown> = { ...parsed };
  delete rest['provider_token'];
  delete rest['provider_refresh_token'];
  return JSON.stringify(rest);
}

// A write is two steps (the key, then the ciphertext), so calls for one name run one after another: a read
// between the steps would pair a new key with old bytes and answer "signed out" (#818). Shared by every store,
// since the app's client and the sign-out can each hold their own.
const queues = new Map<string, Promise<unknown>>();

function inTurn<T>(key: string, run: () => Promise<T>): Promise<T> {
  const next = (queues.get(key) ?? Promise.resolve()).then(run, run);
  // The queue keeps only when the call ended, never its answer (a read's answer is the session).
  const ended = () => undefined;
  queues.set(key, next.then(ended, ended));
  return next;
}

export class LargeSecureStore {
  private readonly keys: KeyStore;
  private readonly blobs: BlobStore;
  private readonly cipher: Cipher;

  constructor(parts: { keys?: KeyStore; blobs?: BlobStore; cipher?: Cipher } = {}) {
    this.keys = parts.keys ?? SecureStore;
    this.blobs = parts.blobs ?? AsyncStorage;
    this.cipher = parts.cipher ?? aesGcm;
  }

  getItem(key: string): Promise<string | null> {
    return inTurn(key, () => this.read(key));
  }

  setItem(key: string, value: string): Promise<void> {
    return inTurn(key, () => this.write(key, value));
  }

  removeItem(key: string): Promise<void> {
    return inTurn(key, () => this.remove(key));
  }

  private async read(key: string): Promise<string | null> {
    const sealed = await this.blobs.getItem(key);
    if (sealed === null) return null;
    const aesKey = await this.keys.getItemAsync(keyName(key), KEYCHAIN);
    if (aesKey === null) return null;
    try {
      return await this.cipher.open(aesKey, sealed);
    } catch {
      // A value that does not open (another key, a changed byte) is no session.
      return null;
    }
  }

  private async write(key: string, value: string): Promise<void> {
    const aesKey = await this.cipher.newKey();
    const sealed = await this.cipher.seal(aesKey, dropProviderTokens(value));
    await this.keys.setItemAsync(keyName(key), aesKey, KEYCHAIN);
    await this.blobs.setItem(key, sealed);
  }

  private async remove(key: string): Promise<void> {
    await this.blobs.removeItem(key);
    await this.keys.deleteItemAsync(keyName(key), KEYCHAIN);
  }
}
