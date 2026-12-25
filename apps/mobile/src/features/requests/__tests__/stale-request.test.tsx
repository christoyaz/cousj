// Goes to apps/mobile/src/features/requests/__tests__/. M29 left open while the passenger takes the request back. 05 §7.2:
// ['request', id] is read again on request.* notifications. The mocks and fixtures are RequestRoute.test.tsx's.
import {
  act,
  cleanup,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from 'expo-router/testing-library';
import { router } from 'expo-router';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { signalNotification } from '../../../lib/notification-signal';
import { TestRootLayout } from '../../../test/TestRootLayout';
import { RequestRoute } from '../screens/RequestRoute';

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: Record<string, unknown>; signal: AbortSignal };

const mockCalls: Call[] = [];
const mockQuotes: { body: unknown; signal: AbortSignal }[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
let mockQuote: () => Promise<{ data: unknown; error: unknown }>;

jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args: Record<string, unknown>) => ({
      abortSignal: (signal: AbortSignal) => {
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
    functions: {
      invoke: (_name: string, options: { body: unknown; signal: AbortSignal }) => {
        mockQuotes.push(options);
        return mockQuote();
      },
    },
  }),
}));

// The key of each write: a fixed uuid, since the native module is absent under Jest.
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000001-0000-4000-8000-000000000000' }));

// The map is a stand-in that records what it was asked to draw (the library is native).
const mockMap = jest.fn<undefined, [Record<string, unknown>]>();
jest.mock('../../../map', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    RouteMap: (props: Record<string, unknown>) => {
      mockMap(props);
      return <View testID="request.map" />;
    },
  };
});

const REQUEST_ID = '11111111-2222-4333-8444-555555555555';
const TRIP_ID = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
const QUOTE_ID = '4f0c1c52-8a57-4d0e-9a52-0d5d3a1f7b66';
const STOP_A = '7b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b44';
const STOP_B = '8b0c1c52-8a57-4d0e-9a52-0d5d3a1f7b55';
const FUTURE = '2999-01-01T00:00:00.000Z';

const MAYA = {
  id: 'f0e1d2c3-b4a5-4968-8776-655443322110',
  first_name: 'Maya',
  last_name: 'Khoury',
};
const CAMPUS = {
  id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
  code: 'CST',
  short_name: 'CST Mar Roukoz',
};
const DETAIL = {
  id: REQUEST_ID,
  kind: 'request',
  status: 'pending',
  scope: 'occurrence',
  decided_at: null,
  created_at: '2026-12-17T03:00:00+00:00',
  expires_at: '2026-12-18T03:00:00+00:00',
  closed_reason: null,
  note: null,
  other_member: { ...MAYA, verified: true },
  pickup: { label: 'Jal el Dib, by the bus stop', point: { lat: 33.9, lng: 35.58 } },
  trip: {
    id: TRIP_ID,
    status: 'scheduled',
    direction: 'to_campus',
    campus: CAMPUS,
    seats_left: 2,
    departure_at: '2026-12-18T05:20:00+00:00',
    latest_arrival_at: '2026-12-18T06:30:00+00:00',
    route_version: 1,
    edit_seq: 0,
  },
};

const quoteAnswer = (quoteId = QUOTE_ID, breaks = false) => {
  const campusEta = breaks ? '2026-12-18T06:37:00.000Z' : '2026-12-18T06:20:00.000Z';
  return {
    quote_id: quoteId,
    expires_at: FUTURE,
    route_version: 1,
    detour_s: 240,
    detour_m: 900,
    new_stop_eta_at: '2026-12-18T05:31:00.000Z',
    campus_eta_at: campusEta,
    breaks_promise: breaks,
    late_by_s: breaks ? 420 : 0,
    shifts: [],
    estimated: false,
    route: '_p~iF~ps|U',
    stops: [
      { seq: 0, kind: 'origin', stop_id: STOP_A, eta_at: '2026-12-18T05:20:00.000Z' },
      { seq: 1, kind: 'pickup', stop_id: null, eta_at: '2026-12-18T05:31:00.000Z' },
      { seq: 2, kind: 'destination', stop_id: STOP_B, eta_at: campusEta },
    ],
  };
};

const ok = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });
const reads =
  (detail: unknown, write: (call: Call) => Promise<Answer> = () => ok({})) =>
  (call: Call) =>
    call.name === 'get_ride_request' ? ok(detail) : write(call);
/** Accept, once the quote is in and it can be pressed. */
const readyAccept = async () => {
  const accept = await screen.findByRole('button', { name: 'Accept' });
  await waitFor(() => expect(accept).toBeEnabled());
  return accept;
};

beforeEach(() => {
  mockCalls.length = 0;
  mockMap.mockClear();
  mockQuotes.length = 0;
  mockRespond = reads(DETAIL);
  mockQuote = () => Promise.resolve({ data: quoteAnswer(), error: null });
});

afterEach(async () => {
  await cleanup();
});

function renderRequest() {
  return renderRouter(
    {
      _layout: TestRootLayout,
      'requests/index': () => <View testID="requests-stub" />,
      'request/[requestId]': RequestRoute,
      'trip/[tripId]/index': () => <View testID="trip-stub" />,
      help: () => <View testID="help-stub" />,
      'person/[userId]': () => <View testID="person-stub" />,
    },
    { initialUrl: `/request/${REQUEST_ID}` },
  );
}

it('DS-04: Karim reads the request while its passenger withdraws it (request.withdrawn): the page says it is no longer open', async () => {
  await renderRequest();
  await readyAccept();
  mockRespond = reads({ ...DETAIL, status: 'withdrawn', decided_at: '2026-12-17T04:00:00+00:00' });
  await act(async () => {
    signalNotification();
    await Promise.resolve();
  });
  await act(() => jest.advanceTimersByTimeAsync(60_000)); // renderRouter's timers are fake
  expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  expect(screen.getByTestId('request.closed')).toBeOnTheScreen();
});

it('a re-read that gets no answer keeps the request shown, and the next signal reads again', async () => {
  await renderRequest();
  await readyAccept();
  mockRespond = () =>
    Promise.resolve({
      data: null,
      error: { code: 'PT408', message: 'timeout', details: null, hint: 'errors.timeout' },
      status: 408,
    });
  await act(async () => {
    signalNotification();
    await Promise.resolve();
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByRole('button', { name: 'Accept' })).toBeOnTheScreen();
  mockRespond = reads({ ...DETAIL, status: 'withdrawn', decided_at: '2026-12-17T04:00:00+00:00' });
  await act(async () => {
    signalNotification();
    await Promise.resolve();
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByTestId('request.closed')).toBeOnTheScreen();
});

const BOOKING_ID = 'b0b0b0b0-1111-4222-8333-444444444444';
const ACCEPTED = { ...DETAIL, status: 'accepted', decided_at: '2026-12-17T04:00:00+00:00' };
const signalAndSettle = async () => {
  await act(async () => {
    signalNotification();
    await Promise.resolve();
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
};

it('my own Accept is on its way: a signal does not read the page as closed under it', async () => {
  let answerAccept: (answer: Answer) => void = () => undefined;
  mockRespond = (call) =>
    call.name === 'get_ride_request'
      ? ok(DETAIL)
      : new Promise<Answer>((resolve) => {
          answerAccept = resolve;
        });
  const rendered = renderRequest();
  await Promise.resolve(rendered);
  await fireEvent.press(await readyAccept());
  mockRespond = (call) =>
    call.name === 'get_ride_request'
      ? ok(ACCEPTED)
      : new Promise<Answer>((resolve) => {
          answerAccept = resolve;
        });
  await signalAndSettle();
  expect(screen.queryByTestId('request.closed')).toBeNull();
  await act(async () => {
    answerAccept({
      data: { outcome: 'accepted', booking_id: BOOKING_ID },
      error: null,
      status: 200,
    });
    await Promise.resolve();
  });
  await waitFor(() => expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`));
});

it('my own Accept got no answer, and the next read finds it accepted: the trip opens, not "no longer open"', async () => {
  mockRespond = (call) =>
    call.name === 'get_ride_request'
      ? ok(DETAIL)
      : Promise.resolve({
          data: null,
          error: { code: 'PT408', message: 'timeout', details: null, hint: 'errors.timeout' },
          status: 408,
        });
  const said = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation(() => undefined);
  said.mockClear();
  const rendered = renderRequest();
  await Promise.resolve(rendered);
  await fireEvent.press(await readyAccept());
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  mockRespond = reads(ACCEPTED);
  await signalAndSettle();
  expect(screen.queryByTestId('request.closed')).toBeNull();
  await waitFor(() => expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`));
  // The page is left without a tap: it says what happened (05 §14 4.1.3).
  expect(said).toHaveBeenCalledWith('Request accepted', { queue: true });
  said.mockRestore();
});

it('accepted on another phone first: my Accept is refused, the page stays closed when a read finds it accepted', async () => {
  mockRespond = (call) =>
    call.name === 'get_ride_request'
      ? ok(DETAIL)
      : Promise.resolve({
          data: null,
          error: {
            code: 'PT409',
            message: 'invalid_state',
            details: null,
            hint: 'errors.invalid_state',
          },
          status: 409,
        });
  await renderRequest();
  await fireEvent.press(await readyAccept());
  expect(await screen.findByTestId('request.closed')).toBeOnTheScreen();
  mockRespond = reads(ACCEPTED);
  await signalAndSettle();
  expect(screen.getByTestId('request.closed')).toBeOnTheScreen();
});

it('control: opened after the withdrawal, the page says it is no longer open', async () => {
  mockRespond = reads({ ...DETAIL, status: 'withdrawn', decided_at: '2026-12-17T04:00:00+00:00' });
  await renderRequest();
  expect(await screen.findByTestId('request.closed')).toBeOnTheScreen();
});

const WITHDRAWN = { ...DETAIL, status: 'withdrawn', decided_at: '2026-12-17T04:00:00+00:00' };
const openCard = async () => {
  await fireEvent.press(
    screen.getByRole('button', { name: 'Maya Khoury, Verified, asks for a seat' }),
  );
  await act(() => jest.advanceTimersByTimeAsync(1_000));
};
const goBack = async () => {
  await act(async () => {
    router.back();
    await Promise.resolve();
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
};
const timedOut = () =>
  Promise.resolve({
    data: null,
    error: { code: 'PT408', message: 'timeout', details: null, hint: 'errors.timeout' },
    status: 408,
  });

it('my late Accept found while the person card is on top: the card stays, the trip opens on return', async () => {
  mockRespond = reads(DETAIL, timedOut);
  const rendered = renderRequest();
  await Promise.resolve(rendered);
  await fireEvent.press(await readyAccept());
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  await openCard();
  mockRespond = reads(ACCEPTED);
  await signalAndSettle();
  expect(rendered.getPathname()).toBe(`/person/${MAYA.id}`);
  await goBack();
  expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`);
});

it('closed while the person card is on top: said on return, not over the card', async () => {
  const said = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
    .mockImplementation(() => undefined);
  const platform = jest.replaceProperty(Platform, 'OS', 'ios');
  said.mockClear();
  const rendered = renderRequest();
  await Promise.resolve(rendered);
  await readyAccept();
  await openCard();
  mockRespond = reads(WITHDRAWN);
  await signalAndSettle();
  const closedSaid = () => said.mock.calls.filter(([text]) => /no longer open/.test(text)).length;
  expect(closedSaid()).toBe(0);
  await goBack();
  expect(closedSaid()).toBe(1);
  platform.restore();
  said.mockRestore();
});

it('a re-read blocked on the way keeps the request shown', async () => {
  await renderRequest();
  await readyAccept();
  mockRespond = () =>
    Promise.resolve({
      data: null,
      error: { message: '<html><body>Blocked</body></html>' },
      status: 503,
    });
  await signalAndSettle();
  expect(screen.getByRole('button', { name: 'Accept' })).toBeOnTheScreen();
  expect(screen.queryByTestId('request.error')).toBeNull();
});

it('a signal while my Accept is on its way is read once the answer is lost', async () => {
  let answerAccept: (answer: Answer) => void = () => undefined;
  const pending = () =>
    new Promise<Answer>((resolve) => {
      answerAccept = resolve;
    });
  mockRespond = reads(DETAIL, pending);
  const rendered = renderRequest();
  await Promise.resolve(rendered);
  await fireEvent.press(await readyAccept());
  mockRespond = reads(WITHDRAWN, pending);
  await signalAndSettle();
  await act(async () => {
    answerAccept(await timedOut());
    await Promise.resolve();
  });
  await act(() => jest.advanceTimersByTimeAsync(1_000));
  expect(screen.getByTestId('request.closed')).toBeOnTheScreen();
});
