// M43's route (05 M43, §3.2 `(app)/notifications`; B25): it reads the newest page with useInbox, hands the rows
// to the pure InboxScreen under the bar (Back and the title), marks everything read once they show, and
// navigates where a tapped row leads (notificationRoute, 05 §11), or shows M68 for a row that leads nowhere
// valid. A failed read is the error state with Try again and Get help (M67). The client is a fake of the
// api-client's interfaces; the ids are fixtures.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { InboxRoute } from '../index';

type Answer = { data: unknown; error: unknown; status: number };

const mockRouter = {
  push: jest.fn(),
  back: jest.fn(),
  replace: jest.fn(),
  canGoBack: jest.fn(() => true),
};
const mockReplies: Record<string, (Answer | Promise<Answer>)[]> = {};
const mockCalls: { name: string; args: unknown; signal: AbortSignal }[] = [];

// M68 comes from the boot feature, whose gate reaches AsyncStorage: its Jest stand-in, as router.test.tsx uses.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => mockRouter,
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        mockCalls.push({ name, args, signal });
        const reply = mockReplies[name]?.shift();
        return reply === undefined
          ? Promise.reject(new Error(`unexpected ${name}`))
          : Promise.resolve(reply);
      },
    }),
  }),
}));

const REQUEST = '7b9d1f3a-5c7e-4a9b-8d1f-3a5c7e9b1d2f';
const TRIP = '3c5e7a9b-1d2f-4a6b-8c9d-0e1f2a3b4c5d';
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const NO_NETWORK: Answer = {
  data: null,
  error: { message: 'TypeError: Network request failed' },
  status: 0,
};

const row = (id: string, ctx: Record<string, unknown>, readAt: string | null = null) => ({
  id,
  type: 'request.created',
  ctx,
  deep_link: null,
  created_at: new Date(Date.now() - 60_000).toISOString(),
  read_at: readAt,
});
const page = (notifications: unknown[]) => ok({ notifications, has_more: false });
const named = (name: string) => mockCalls.filter((call) => call.name === name);

beforeEach(() => {
  jest.clearAllMocks();
  mockCalls.length = 0;
  for (const name of Object.keys(mockReplies)) delete mockReplies[name];
  mockRouter.canGoBack.mockReturnValue(true);
});

describe('InboxRoute (M43)', () => {
  it('shows the bar and the rows, and marks everything read once they show', async () => {
    mockReplies['list_notifications'] = [
      page([
        row('00000000-0000-4000-8000-000000000001', {
          member_name: 'Maya Khoury',
          request_id: REQUEST,
        }),
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    expect(screen.getByRole('header', { name: 'Notifications' })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Back' })).toBeOnTheScreen();
    expect(
      await screen.findByRole('button', { name: /Maya Khoury asks for a seat/ }),
    ).toBeOnTheScreen();
    await waitFor(() => expect(named('mark_notifications_read')).toHaveLength(1));
    expect(named('list_notifications')).toHaveLength(1);
  });

  it('opens where a tapped row leads', async () => {
    mockReplies['list_notifications'] = [
      page([
        row('00000000-0000-4000-8000-000000000001', {
          member_name: 'Maya Khoury',
          request_id: REQUEST,
        }),
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    await fireEvent.press(
      await screen.findByRole('button', { name: /Maya Khoury asks for a seat/ }),
    );
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/request/[requestId]',
      params: { requestId: REQUEST },
    });
  });

  it('shows M68 for a row that leads nowhere valid, and Go to Home goes to the index', async () => {
    mockReplies['list_notifications'] = [
      page([
        row('00000000-0000-4000-8000-000000000002', {
          member_name: 'Lea Azar',
          request_id: 'not-a-uuid',
        }),
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /Lea Azar asks for a seat/ }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByTestId('not-found')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to Home' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('keeps the bar over M68, and Back there shows the rows again', async () => {
    mockReplies['list_notifications'] = [
      page([
        row('00000000-0000-4000-8000-000000000002', {
          member_name: 'Lea Azar',
          request_id: 'not-a-uuid',
        }),
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /Lea Azar asks for a seat/ }));
    expect(screen.getByTestId('not-found')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Notifications' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(screen.queryByTestId('not-found')).toBeNull();
    expect(screen.getByRole('button', { name: /Lea Azar asks for a seat/ })).toBeOnTheScreen();
    expect(named('list_notifications')).toHaveLength(1);
  });

  it('keeps the list mounted under M68, so Back finds it where it was (05 M43)', async () => {
    mockReplies['list_notifications'] = [
      page([
        row('00000000-0000-4000-8000-000000000002', {
          member_name: 'Lea Azar',
          request_id: 'not-a-uuid',
        }),
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    const rowName = /Lea Azar asks for a seat/;
    await fireEvent.press(await screen.findByRole('button', { name: rowName }));
    expect(screen.getByTestId('not-found')).toBeOnTheScreen();
    // The same list instance is still there, its scroll place with it; M68 covers it, hidden from a screen reader.
    expect(screen.getByTestId('inbox.list', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByRole('button', { name: rowName })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByTestId('not-found')).toBeNull();
    expect(screen.getByRole('button', { name: rowName })).toBeOnTheScreen();
  });

  it("makes Android's own Back over M68 return to the rows too, and lets it go once they show", async () => {
    type Handler = Parameters<typeof BackHandler.addEventListener>[1];
    const listeners: { handler: Handler; remove: jest.Mock }[] = [];
    const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
      const entry = { handler, remove: jest.fn() };
      listeners.push(entry);
      return { remove: entry.remove };
    });
    try {
      mockReplies['list_notifications'] = [
        page([
          row('00000000-0000-4000-8000-000000000002', {
            member_name: 'Lea Azar',
            request_id: 'not-a-uuid',
          }),
        ]),
      ];
      mockReplies['mark_notifications_read'] = [ok(1)];
      await renderWithI18n(<InboxRoute />);
      await fireEvent.press(
        await screen.findByRole('button', { name: /Lea Azar asks for a seat/ }),
      );
      expect(screen.getByTestId('not-found')).toBeOnTheScreen();
      const live = listeners.filter((entry) => entry.remove.mock.calls.length === 0);
      expect(live).toHaveLength(1);
      let handled: boolean | null | undefined;
      await act(async () => {
        handled = live[0]?.handler({ type: 'hardwareBackPress', timeStamp: 0 });
        await Promise.resolve();
      });
      expect(handled).toBe(true);
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(screen.getByRole('button', { name: /Lea Azar asks for a seat/ })).toBeOnTheScreen();
      expect(live[0]?.remove).toHaveBeenCalledTimes(1);
    } finally {
      add.mockRestore();
    }
  });

  it("opens a changed trip's page with the changes sheet asked for (M32)", async () => {
    const departure = new Date(Date.now() + 86_400_000).toISOString();
    mockReplies['list_notifications'] = [
      page([
        {
          ...row('00000000-0000-4000-8000-000000000004', {
            driver_name: 'Maya Khoury',
            trip_id: TRIP,
            departure_at: departure,
          }),
          type: 'trip.edited',
        },
      ]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /Maya Khoury changed/ }));
    expect(mockRouter.push).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/trip/[tripId]',
      params: { tripId: TRIP, sheet: 'changes' },
    });
  });

  it('keeps the inbox open for a row of a type the app does not know (it leads to the inbox)', async () => {
    mockReplies['list_notifications'] = [
      page([{ ...row('00000000-0000-4000-8000-000000000003', {}), type: 'staff.something_new' }]),
    ];
    mockReplies['mark_notifications_read'] = [ok(1)];
    await renderWithI18n(<InboxRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: /Trip update/ }));
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.queryByTestId('not-found')).toBeNull();
  });

  it('shows a failed read with Try again, which reads again, and Get help, which opens M67', async () => {
    mockReplies['list_notifications'] = [NO_NETWORK, page([])];
    mockReplies['mark_notifications_read'] = [ok(0)];
    await renderWithI18n(<InboxRoute />);
    expect(
      await screen.findByText('No connection. Check your network and try again.'),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/help');
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No notifications yet.')).toBeOnTheScreen();
    expect(named('list_notifications')).toHaveLength(2);
  });

  it('aborts the read when the inbox closes', async () => {
    mockReplies['list_notifications'] = [new Promise<Answer>(() => undefined)];
    const view = await renderWithI18n(<InboxRoute />);
    await waitFor(() => expect(named('list_notifications')).toHaveLength(1));
    await view.unmount();
    expect(named('list_notifications')[0]?.signal.aborted).toBe(true);
  });

  it('still marks everything read, once, when the inbox closes before the page answers', async () => {
    mockReplies['list_notifications'] = [new Promise<Answer>(() => undefined)];
    mockReplies['mark_notifications_read'] = [ok(0)];
    const view = await renderWithI18n(<InboxRoute />);
    await waitFor(() => expect(named('list_notifications')).toHaveLength(1));
    expect(named('mark_notifications_read')).toHaveLength(0);
    await view.unmount();
    expect(named('mark_notifications_read')).toHaveLength(1);
  });

  it('goes back, or to the start when the inbox was the first page (a deep link)', async () => {
    mockReplies['list_notifications'] = [page([]), page([])];
    mockReplies['mark_notifications_read'] = [ok(0), ok(0)];
    const view = await renderWithI18n(<InboxRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await act(async () => {
      await Promise.resolve();
    });
    await view.unmount();
    mockRouter.canGoBack.mockReturnValue(false);
    await renderWithI18n(<InboxRoute />);
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('loads the older page at the end of the list, before the last row held (lane review, 15 Dec 2026)', async () => {
    const first = '00000000-0000-4000-8000-000000000011';
    const second = '00000000-0000-4000-8000-000000000012';
    mockReplies['list_notifications'] = [
      ok({ notifications: [row(first, { member_name: 'Maya Khoury' })], has_more: true }),
      NO_NETWORK,
      page([row(second, { member_name: 'Karim Haddad' })]),
    ];
    mockReplies['mark_notifications_read'] = [ok({ marked: 1 })];
    await renderWithI18n(<InboxRoute />);
    await screen.findByText('Maya Khoury', { exact: false });
    await fireEvent(screen.getByTestId('inbox.list'), 'onEndReached');
    // The older page failed: the rows stay, and Try again asks for it again.
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    await screen.findByText('Karim Haddad', { exact: false });
    expect(screen.getByText('Maya Khoury', { exact: false })).toBeOnTheScreen();
    const lists = named('list_notifications').map((call) => call.args as { p_before?: string });
    expect(lists.map((args) => args.p_before)).toEqual([undefined, first, first]);
  });
});
