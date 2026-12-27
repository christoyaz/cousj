// Issue #818: a write puts the new key and then the new ciphertext; a read between the two must not pair them
// and answer "signed out". Calls for one name run one after another, whichever store made them.
import { secureStoreFakes } from '../test/secure-store-fakes';
import { LargeSecureStore } from './large-secure-store';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-crypto', () => ({ AESKeySize: { AES256: 256 } }));

const KEY = 'sb-api-auth-token';

/** The fakes, with a ciphertext write that waits until the test lets it through. */
function slowBlobs() {
  const fakes = secureStoreFakes();
  const write = fakes.blobs.setItem.bind(fakes.blobs);
  let release: () => void = () => undefined;
  let reached: () => void = () => undefined;
  const halfWritten = new Promise<void>((resolve) => (reached = resolve));
  const hold = () => {
    fakes.blobs.setItem = async (key, value) => {
      reached();
      await new Promise<void>((resolve) => (release = resolve));
      return write(key, value);
    };
  };
  return { ...fakes, hold, halfWritten, release: () => release() };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('LargeSecureStore, calls that overlap (#818)', () => {
  it('a read during a write answers the new value, never signed out', async () => {
    const fakes = slowBlobs();
    const store = new LargeSecureStore(fakes);
    await store.setItem(KEY, '"one"');
    fakes.hold();
    const writing = store.setItem(KEY, '"two"');
    await fakes.halfWritten;
    const reading = store.getItem(KEY);
    await settle();
    fakes.release();
    await writing;
    expect(await reading).toBe('"two"');
  });

  it('the same across two stores over the same storage', async () => {
    const fakes = slowBlobs();
    await new LargeSecureStore(fakes).setItem(KEY, '"one"');
    fakes.hold();
    const writing = new LargeSecureStore(fakes).setItem(KEY, '"two"');
    await fakes.halfWritten;
    const reading = new LargeSecureStore(fakes).getItem(KEY);
    await settle();
    fakes.release();
    await writing;
    expect(await reading).toBe('"two"');
  });

  it('a removal during a write leaves nothing behind', async () => {
    const fakes = slowBlobs();
    const store = new LargeSecureStore(fakes);
    fakes.hold();
    const writing = store.setItem(KEY, '"one"');
    await fakes.halfWritten;
    const removing = store.removeItem(KEY);
    await settle();
    fakes.release();
    await Promise.all([writing, removing]);
    expect(fakes.blobs.map.size).toBe(0);
    expect(fakes.keys.map.size).toBe(0);
  });

  it('a write that fails does not stop the calls after it', async () => {
    const fakes = secureStoreFakes();
    const store = new LargeSecureStore(fakes);
    await store.setItem(KEY, '"one"');
    const write = fakes.keys.setItemAsync.bind(fakes.keys);
    fakes.keys.setItemAsync = () => Promise.reject(new Error('the Keystore is busy'));
    await expect(store.setItem(KEY, '"two"')).rejects.toThrow('busy');
    fakes.keys.setItemAsync = write;
    expect(await store.getItem(KEY)).toBe('"one"');
  });
});
