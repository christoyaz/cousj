// Whose cards may be shown (B96): the member of the session stored on the phone, read without asking auth-js,
// whose refresh offline takes tens of seconds. Sign-out removes that stored session first.
import { currentOwner } from '../owner';

let mockStored: () => Promise<string | null>;
jest.mock('../../../lib/large-secure-store', () => ({
  LargeSecureStore: class {
    getItem() {
      return mockStored();
    }
  },
}));
jest.mock('../../../lib/supabase', () => ({
  SESSION_STORAGE_KEY: 'sb-auth-token',
  // A session read that never answers: the owner must not wait for it.
  getSupabase: () => ({ auth: { getSession: () => new Promise(() => {}) } }),
}));

describe('currentOwner', () => {
  it("is the stored session's member", async () => {
    mockStored = () => Promise.resolve(JSON.stringify({ user: { id: 'u1' }, expires_at: 1 }));
    expect(await currentOwner()).toBe('u1');
  });

  it('is nobody with no stored session, or one that cannot be read', async () => {
    for (const stored of [
      () => Promise.resolve(null),
      () => Promise.resolve('{'),
      () => Promise.resolve('{"user":{}}'),
      () => Promise.resolve('null'),
      () => Promise.reject(new Error('locked')),
    ]) {
      mockStored = stored;
      expect(await currentOwner()).toBeNull();
    }
  });
});
