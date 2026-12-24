// LargeSecureStore (05 §2, §6.1, §7.6; 08 §5.7; ADR 0006): the session is AES-GCM ciphertext in AsyncStorage,
// its key alone sits in SecureStore (this device only, when unlocked), and the IdP's provider tokens never
// reach either (T-AUTH-UNIT-02, storage part).
import { AESKeySize } from 'expo-crypto';
import { WHEN_UNLOCKED_THIS_DEVICE_ONLY } from 'expo-secure-store';
import { secureStoreFakes } from '../test/secure-store-fakes';
import { LargeSecureStore, aesGcm, dropProviderTokens } from './large-secure-store';
import { createSupabase, SESSION_STORAGE_KEY } from './supabase';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockGenerate = jest.fn();
const mockImport = jest.fn();
const mockFromCombined = jest.fn();
const mockEncrypt = jest.fn();
const mockDecrypt = jest.fn();
jest.mock('expo-crypto', () => ({
  AESKeySize: { AES128: 128, AES192: 192, AES256: 256 },
  AESEncryptionKey: {
    generate: (...args: unknown[]): unknown => mockGenerate(...args),
    import: (...args: unknown[]): unknown => mockImport(...args),
  },
  AESSealedData: { fromCombined: (...args: unknown[]): unknown => mockFromCombined(...args) },
  aesEncryptAsync: (...args: unknown[]): unknown => mockEncrypt(...args),
  aesDecryptAsync: (...args: unknown[]): unknown => mockDecrypt(...args),
}));

const STORAGE_KEY = 'sb-api-auth-token';
const session = {
  access_token: 'eyJ.fictitious.access',
  refresh_token: 'fictitious-refresh',
  expires_at: 4102444800,
  user: { id: '5b000000-0000-4000-8000-000000000001' },
  provider_token: 'fictitious-provider-token',
  provider_refresh_token: 'fictitious-provider-refresh-token',
};

describe('LargeSecureStore (05 §6.1; 08 §5.7)', () => {
  it('keeps only ciphertext in AsyncStorage and only the key in SecureStore, this device only', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    await store.setItem(STORAGE_KEY, JSON.stringify(session));

    const blob = blobs.map.get(STORAGE_KEY) ?? '';
    expect(blob).not.toBe('');
    expect(blob).not.toContain('fictitious-refresh');
    expect([...keys.map.values()]).toHaveLength(1);
    expect(keys.options.length).toBeGreaterThan(0);
    for (const option of keys.options) {
      expect(option).toEqual({ keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY });
    }
  });

  it('reads back what it wrote, with a fresh key for every write', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    await store.setItem(STORAGE_KEY, '{"a":1}');
    const first = [...keys.map.values()][0];
    await store.setItem(STORAGE_KEY, '{"a":2}');
    expect([...keys.map.values()][0]).not.toBe(first);
    expect(await store.getItem(STORAGE_KEY)).toBe('{"a":2}');
  });

  it('T-AUTH-UNIT-02: never writes the provider tokens (08 §5.7)', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    await store.setItem(STORAGE_KEY, JSON.stringify(session));
    const stored = JSON.parse((await store.getItem(STORAGE_KEY)) ?? '{}') as Record<
      string,
      unknown
    >;
    expect(stored).not.toHaveProperty('provider_token');
    expect(stored).not.toHaveProperty('provider_refresh_token');
    expect(stored['refresh_token']).toBe('fictitious-refresh');
    const everything = [...blobs.map.values(), ...keys.map.values()].join('\n');
    expect(everything).not.toContain('fictitious-provider');
  });

  it('stores a value that is not a JSON object (the PKCE verifier) as it is', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    await store.setItem(`${STORAGE_KEY}-code-verifier`, 'abc123/PASSWORD_RECOVERY');
    expect(await store.getItem(`${STORAGE_KEY}-code-verifier`)).toBe('abc123/PASSWORD_RECOVERY');
  });

  it('answers null when nothing is stored, when the key is gone, or when the ciphertext does not open', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    expect(await store.getItem(STORAGE_KEY)).toBeNull();
    await store.setItem(STORAGE_KEY, '{"a":1}');
    keys.map.clear();
    expect(await store.getItem(STORAGE_KEY)).toBeNull();
    await store.setItem(STORAGE_KEY, '{"a":1}');
    blobs.map.set(STORAGE_KEY, 'key-0|e30=');
    expect(await store.getItem(STORAGE_KEY)).toBeNull();
  });

  it('removes both the ciphertext and its key', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    await store.setItem(STORAGE_KEY, '{"a":1}');
    await store.removeItem(STORAGE_KEY);
    expect(blobs.map.size).toBe(0);
    expect(keys.map.size).toBe(0);
    expect(await store.getItem(STORAGE_KEY)).toBeNull();
  });

  it('names its SecureStore entry with the characters SecureStore accepts', async () => {
    const { keys, blobs, cipher } = secureStoreFakes();
    const store = new LargeSecureStore({ keys, blobs, cipher });
    await store.setItem('sb:odd key/name', '{"a":1}');
    for (const name of keys.map.keys()) expect(name).toMatch(/^[\w.-]+$/);
    expect(await store.getItem('sb:odd key/name')).toBe('{"a":1}');
  });

  it('uses SecureStore and AsyncStorage by default', () => {
    expect(new LargeSecureStore()).toBeInstanceOf(LargeSecureStore);
  });
});

describe('dropProviderTokens (08 §5.7)', () => {
  it('deletes provider_token and provider_refresh_token from a session', () => {
    expect(JSON.parse(dropProviderTokens(JSON.stringify(session)))).toEqual({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at,
      user: session.user,
    });
  });

  it('leaves any other value unchanged', () => {
    for (const value of ['abc123/PKCE', '"a string"', '[1,2]', 'null', '{broken']) {
      expect(dropProviderTokens(value)).toBe(value);
    }
  });
});

describe('aesGcm: expo-crypto AES-256-GCM (ADR 0006)', () => {
  it('makes a 256-bit key and seals and opens through expo-crypto', async () => {
    const key = { encoded: jest.fn().mockResolvedValue('a2V5') };
    mockGenerate.mockResolvedValue(key);
    mockImport.mockResolvedValue(key);
    const sealed = { combined: jest.fn().mockResolvedValue('c2VhbGVk') };
    mockEncrypt.mockResolvedValue(sealed);
    mockFromCombined.mockReturnValue(sealed);
    mockDecrypt.mockResolvedValue(new TextEncoder().encode('{"a":1}'));

    expect(await aesGcm.newKey()).toBe('a2V5');
    expect(mockGenerate).toHaveBeenCalledWith(AESKeySize.AES256);
    expect(key.encoded).toHaveBeenCalledWith('base64');

    expect(await aesGcm.seal('a2V5', '{"a":1}')).toBe('c2VhbGVk');
    expect(mockImport).toHaveBeenCalledWith('a2V5', 'base64');
    const [plaintext, usedKey] = mockEncrypt.mock.calls[0] as [Uint8Array, unknown];
    expect(new TextDecoder().decode(plaintext)).toBe('{"a":1}');
    expect(usedKey).toBe(key);
    expect(sealed.combined).toHaveBeenCalledWith('base64');

    expect(await aesGcm.open('a2V5', 'c2VhbGVk')).toBe('{"a":1}');
    // Bytes, not the base64 text: expo-crypto's Android fromCombined takes a ByteArray only.
    expect(mockFromCombined).toHaveBeenCalledWith(
      Uint8Array.from(Buffer.from('c2VhbGVk', 'base64')),
    );
    expect(mockDecrypt).toHaveBeenCalledWith(sealed, key);
  });
});

/**
 * expo-crypto as its Android code types it (57.0.4, AesCryptoModule.kt): `fromCombined` takes a ByteArray
 * only, while iOS also takes base64 text. The stand-in "cipher" changes nothing; only the types matter.
 */
function androidCrypto(): void {
  const sealedFrom = (bytes: Uint8Array) => ({
    bytes,
    combined: (encoding: string) =>
      Promise.resolve(encoding === 'base64' ? Buffer.from(bytes).toString('base64') : bytes),
  });
  mockGenerate.mockResolvedValue({ encoded: () => Promise.resolve('a2V5') });
  mockImport.mockResolvedValue({});
  mockEncrypt.mockImplementation((plaintext: Uint8Array) => Promise.resolve(sealedFrom(plaintext)));
  mockFromCombined.mockImplementation((combined: unknown) => {
    if (!(combined instanceof Uint8Array))
      throw new TypeError('Cannot convert String to ByteArray');
    return sealedFrom(combined);
  });
  mockDecrypt.mockImplementation((sealed: { bytes: Uint8Array }) => Promise.resolve(sealed.bytes));
}

describe('LargeSecureStore on Android', () => {
  beforeEach(androidCrypto);

  const store = () => {
    const { keys, blobs } = secureStoreFakes();
    return new LargeSecureStore({ keys, blobs, cipher: aesGcm });
  };

  it('reads back what it wrote, with text outside ASCII', async () => {
    const made = store();
    await made.setItem(STORAGE_KEY, '{"name":"Maya — é"}');
    expect(await made.getItem(STORAGE_KEY)).toBe('{"name":"Maya — é"}');
  });

  it('reads back its value when Android 8 and 9 hand over extra zero bytes after it', async () => {
    // expo-crypto 57.0.4 returns the whole buffer it sized with getOutputSize, and the Conscrypt of those
    // versions sizes it 16 bytes too long when decrypting (fixed upstream in expo-crypto 59.0.0).
    mockDecrypt.mockImplementation((sealed: { bytes: Uint8Array }) =>
      Promise.resolve(Uint8Array.from([...sealed.bytes, ...new Uint8Array(16)])),
    );
    const made = store();
    await made.setItem(STORAGE_KEY, '{"a":1}');
    expect(await made.getItem(STORAGE_KEY)).toBe('{"a":1}');
  });

  it('reads a stored value that is not base64 as no session, with no throw', async () => {
    const { keys, blobs } = secureStoreFakes();
    const made = new LargeSecureStore({ keys, blobs, cipher: aesGcm });
    await made.setItem(STORAGE_KEY, '{"a":1}');
    await blobs.setItem(STORAGE_KEY, 'not base64 %%%');
    expect(await made.getItem(STORAGE_KEY)).toBeNull();
  });

  it('gives the sign-in its PKCE verifier, so the code is exchanged', async () => {
    const storage = store();
    await storage.setItem(
      `${SESSION_STORAGE_KEY}-code-verifier`,
      JSON.stringify('fictitious-verifier'),
    );
    const requests: { url: string; body: string }[] = [];
    const client = createSupabase(
      { supabaseUrl: 'http://api.test', supabasePublishableKey: 'sb_publishable_fictitious' },
      {
        storage,
        fetch: (input, init) => {
          requests.push({ url: input as string, body: init?.body as string });
          return Promise.resolve(new Response('{}', { status: 400 }));
        },
      },
    );
    await client.auth.exchangeCodeForSession('fictitious-code');
    expect(requests.map(({ url }) => url)).toEqual([
      'http://api.test/auth/v1/token?grant_type=pkce',
    ]);
    expect(JSON.parse(requests[0]?.body ?? '{}')).toEqual({
      auth_code: 'fictitious-code',
      code_verifier: 'fictitious-verifier',
    });
  });
});
