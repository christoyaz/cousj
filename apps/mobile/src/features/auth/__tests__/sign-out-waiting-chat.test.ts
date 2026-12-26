// A chat message still waiting for the network is the member's: signing out on this phone drops it (05 §9.1).
import { keepWaiting, takeWaiting, waitingEpoch } from '../../chat/waiting-sends';
import { signOutOnThisPhone, type SignOutHerePorts } from '../sign-out-here';

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({}),
  SESSION_STORAGE_KEY: 'session',
}));

const nothing = () => Promise.resolve();
const ports: SignOutHerePorts = {
  endSharing: nothing,
  removeChannels: nothing,
  unregisterPush: nothing,
  removeExport: () => undefined,
  clearOfflineCards: () => Promise.resolve(),
  auth: { signOut: () => Promise.resolve({ error: null }) },
  revoke: nothing,
  store: { getItem: () => Promise.resolve(null), removeItem: nothing },
  storageKey: 'session',
  prepareProviderSignOut: () => Promise.resolve(null),
};

it('drops the messages still waiting to be sent', async () => {
  const send = {
    clientMsgId: '00000000-0000-4000-8000-000000000001',
    content: { body: 'on my way' },
    at: '2026-12-16T08:00:00Z',
    failed: false,
    waiting: true,
  };
  keepWaiting('chat-1', [send], waitingEpoch());
  await signOutOnThisPhone(ports);
  expect(takeWaiting('chat-1')).toEqual([]);
});
