// Goes to apps/mobile/src/features/chat/__tests__/. M42 left open, the topic joined. A message of the other member that the
// hook heard of, or that came before the topic was in, must reach the screen (05 §8). The route and its hook are the real ones;
// the api-client's calls are fakes. Fictitious personas only.
import { act, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { ConversationRoute } from '../screens/ConversationRoute';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const ID = '3c000000-0000-4000-8000-000000000001';
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useLocalSearchParams: () => ({ conversationId: '3c000000-0000-4000-8000-000000000001' }),
  useRouter: () => ({
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
    push: jest.fn(),
  }),
  useIsFocused: () => true,
}));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));

const conversation = {
  id: ID,
  role: 'driver',
  otherMember: {
    id: '3c000000-0000-4000-8000-0000000000a1',
    firstName: 'Maya',
    lastName: 'Khoury',
    verified: true,
  },
  trip: {
    id: '3c000000-0000-4000-8000-0000000000b1',
    status: 'scheduled',
    direction: 'to_campus',
    campus: {
      id: '3c000000-0000-4000-8000-0000000000c1',
      code: 'CST',
      shortName: 'CST Mar Roukoz',
    },
    departureAt: '2026-12-28T05:25:00Z',
  },
  lastMessage: null,
  unreadCount: 0,
  state: 'open',
  openedAt: '2026-12-24T08:00:00Z',
  readOnlyAt: '2027-01-04T08:00:00Z',
  purgeAfter: '2027-02-01T08:00:00Z',
  otherReadAt: null,
};
interface Msg {
  id: number;
  body: string;
}
let mockStored: Msg[];
let mockNetwork: 'up' | 'timeout' | 'edge_blocked';
let mockTopic: { onMessageCreated(id: number): void; onStatus(s: 'joined' | 'lost'): void };
const mockList = jest.fn((query: { after?: number }) =>
  Promise.resolve(
    mockNetwork !== 'up'
      ? { data: null, error: { code: mockNetwork, params: {} } }
      : {
          data: {
            conversation,
            hasMore: false,
            messages: mockStored
              .filter((m) => m.id > (query.after ?? 0))
              .map((m) => ({
                ...m,
                kind: 'text',
                quickReplyCode: null,
                removed: false,
                createdAt: '2026-12-24T09:00:00Z',
                mine: false,
                clientMsgId: null,
              }))
              .reverse(),
          },
          error: null,
        },
  ),
);
jest.mock('@cousj/api-client', () => ({
  ...jest.requireActual<object>('@cousj/api-client'),
  listMessages: (_client: unknown, _id: string, query: { after?: number }) => mockList(query),
  markConversationRead: () =>
    Promise.resolve({ data: { readAt: '2026-12-24T09:01:00Z' }, error: null }),
  subscribeConversation: (_client: unknown, _id: string, handlers: typeof mockTopic) => {
    mockTopic = handlers;
    return { unsubscribe: jest.fn() };
  },
}));

const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-24T09:00:00Z') });
  mockList.mockClear();
  mockNetwork = 'up';
  mockStored = [{ id: 1, body: 'Hello Karim' }];
});
afterEach(() => jest.useRealTimers());

it('control: a message that comes with the topic joined and the network up shows', async () => {
  await renderWithI18n(<ConversationRoute />);
  await wait(10);
  await act(() => mockTopic.onStatus('joined'));
  mockStored.push({ id: 2, body: 'I will be at the kiosk' });
  await act(() => mockTopic.onMessageCreated(2));
  await wait(10);
  expect(screen.getByText('I will be at the kiosk')).toBeOnTheScreen();
});

it('DS-05: the read after message.created gets no answer once, the topic stays joined: the message shows within a minute', async () => {
  await renderWithI18n(<ConversationRoute />);
  await wait(10);
  await act(() => mockTopic.onStatus('joined'));
  mockStored.push({ id: 2, body: 'I will be at the kiosk' });
  mockNetwork = 'timeout';
  await act(() => mockTopic.onMessageCreated(2));
  await wait(10);
  mockNetwork = 'up';
  await wait(60_000);
  expect(screen.getByText('I will be at the kiosk')).toBeOnTheScreen();
});

it('a read after message.created that a filter blocked is made again', async () => {
  await renderWithI18n(<ConversationRoute />);
  await wait(10);
  await act(() => mockTopic.onStatus('joined'));
  mockStored.push({ id: 2, body: 'I will be at the kiosk' });
  mockNetwork = 'edge_blocked';
  await act(() => mockTopic.onMessageCreated(2));
  await wait(10);
  mockNetwork = 'up';
  await wait(60_000);
  expect(screen.getByText('I will be at the kiosk')).toBeOnTheScreen();
});

it('DS-05: a message stored after the first read and before the topic first joins shows once it has joined', async () => {
  await renderWithI18n(<ConversationRoute />);
  await wait(10);
  expect(screen.getByText('Hello Karim')).toBeOnTheScreen();
  mockStored.push({ id: 2, body: 'I will be at the kiosk' }); // sent while nobody was joined: no event reaches this phone
  await wait(1_000);
  await act(() => mockTopic.onStatus('joined'));
  await wait(60_000);
  expect(screen.getByText('I will be at the kiosk')).toBeOnTheScreen();
});
