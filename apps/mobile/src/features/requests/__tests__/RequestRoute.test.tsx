// M29's route wired (05 M29, §3.2 `(app)/request/[requestId].tsx`; B33 Z3): it reads get_ride_request under
// 05 §4.4's 10 s, asks the insert quote, and sends accept_ride_request or decline_ride_request. After an answer the
// route leaves (an accept to the trip page, a decline to the Requests tab) and Accept can never be sent a second
// time from the same screen. A request no longer open shows the closed state. The Supabase client is a fake that
// answers as postgrest-js and the Edge Function client do; queried by role and name. Fictitious personas only.
import {
  act,
  cleanup,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from 'expo-router/testing-library';
import { AccessibilityInfo, Platform, View } from 'react-native';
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
const BOOKING_ID = 'b0b0b0b0-1111-4222-8333-444444444444';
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

/** An invite to me (the passenger), as get_ride_request answers it: the pin's point stays hidden until I accept. */
const INVITE = {
  ...DETAIL,
  kind: 'invite',
  note: null,
  pickup: { label: 'Jal el Dib', point: null },
  other_member: { ...MAYA, verified: false },
};

const T = (hhmm: string) => `2026-12-18T${hhmm}:00+00:00`;
const stop = (seq: number, kind: string, label: string, lat: number) => ({
  seq,
  kind,
  label,
  point: { lat, lng: 35.56 },
  eta_at: T('05:30'),
  promised_at: null,
  status: 'pending',
});
/** The driver's own trip as get_trip answers it: the current route and the stops that anchor the map. */
const DRIVER_TRIP = {
  relation: 'driver',
  id: TRIP_ID,
  status: 'scheduled',
  is_full: false,
  direction: 'to_campus',
  campus: CAMPUS,
  departure_at: T('05:20'),
  latest_arrival_at: T('06:30'),
  planned_arrival_at: T('06:20'),
  seats_total: 3,
  seats_left: 2,
  edit_seq: 0,
  route_version: 1,
  route_status: 'ready',
  notes: null,
  route: '_p~iF~ps|U_ulLnnqC',
  driver: { ...MAYA, verified: true },
  stops: [stop(0, 'origin', 'Kaslik', 33.98), stop(1, 'destination', 'CST Mar Roukoz', 33.87)],
  co_riders: [],
  pending_requests_count: 1,
  boarding_at: null,
  started_at: null,
  arrived_at: null,
  seats: [],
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
const raised = (code: string, status = 409, detail?: object) =>
  Promise.resolve({
    data: null,
    error: {
      code: `PT${String(status)}`,
      message: code,
      details: detail === undefined ? null : JSON.stringify(detail),
      hint: `errors.${code}`,
    },
    status,
  });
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
const answered = (name: string) => mockCalls.filter((c) => c.name === name);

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

describe('RequestRoute (M29)', () => {
  it('says a weekly request asks for every week, and a one-day request does not (B37)', async () => {
    mockRespond = reads({ ...DETAIL, scope: 'weekly' }, () => ok({}));
    await Promise.resolve(renderRequest());
    await readyAccept();
    expect(screen.getByText('Asks for every Friday, not only this one')).toBeOnTheScreen();
    await screen.unmount();
    mockRespond = reads(DETAIL, () => ok({}));
    await Promise.resolve(renderRequest());
    await readyAccept();
    expect(screen.queryByText(/Asks for every/)).toBeNull();
  });

  it('accepts with the shown quote, then opens the trip page and can never send a second Accept', async () => {
    mockRespond = reads(DETAIL, () => ok({ outcome: 'accepted', booking_id: BOOKING_ID }));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    const accept = await readyAccept();
    expect(answered('get_ride_request')[0]?.args).toEqual({ p_request_id: REQUEST_ID });
    expect(mockQuotes[0]?.body).toEqual({ mode: 'insert', request_id: REQUEST_ID });
    expect(screen.getByText('Jal el Dib, by the bus stop')).toBeOnTheScreen();
    expect(screen.getByText(/Adds 4 min/)).toBeOnTheScreen();
    // Two presses in the same tick: one send.
    await fireEvent.press(accept);
    await fireEvent.press(accept);
    await waitFor(() => expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`));
    expect(answered('accept_ride_request')).toHaveLength(1);
    expect(answered('accept_ride_request')[0]?.args).toEqual({
      p_request_id: REQUEST_ID,
      p_route_quote_id: QUOTE_ID,
      p_ack_late_risk: false,
      p_client_request_id: '00000001-0000-4000-8000-000000000000',
    });
    // The answered screen holds no Accept any more, wherever the stack keeps it.
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull();
  });

  it('draws the current route and the start, then the new route dashed once the quote is in, and the request point (S0-108)', async () => {
    mockRespond = (call) => (call.name === 'get_trip' ? ok(DRIVER_TRIP) : reads(DETAIL)(call));
    // The quote's route differs from the trip's, so the two cannot be swapped unseen.
    mockQuote = () =>
      Promise.resolve({
        data: { ...quoteAnswer(), route: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
        error: null,
      });
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await readyAccept();
    await screen.findByTestId('request.map');
    const last = mockMap.mock.calls.at(-1)?.[0];
    expect(answered('get_trip')[0]?.args).toEqual({ p_trip_id: TRIP_ID });
    expect(last).toMatchObject({
      routeParts: [expect.any(Array)],
      requestPin: { lat: 33.9, lng: 35.58 },
      campus: { code: 'CST' },
    });
    expect(last?.previewRoute).toHaveLength(3);
    expect((last?.routeParts as unknown[][])[0]).toHaveLength(2);
    expect(last?.stops).toEqual([]);
  });

  it('reads the trip again after route_changed, so the solid route is the new one (S-STALE)', async () => {
    let reads = 0;
    mockRespond = (call) => {
      if (call.name === 'get_trip') {
        reads += 1;
        return ok(
          reads === 1 ? DRIVER_TRIP : { ...DRIVER_TRIP, route: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
        );
      }
      return call.name === 'get_ride_request' ? ok(DETAIL) : raised('route_changed');
    };
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await fireEvent.press(await readyAccept());
    await waitFor(() => expect(answered('get_trip')).toHaveLength(2));
    await waitFor(() =>
      expect((mockMap.mock.calls.at(-1)?.[0]?.routeParts as unknown[][])[0]).toHaveLength(3),
    );
  });

  it('shows no map when the trip cannot be read, and the screen still answers', async () => {
    mockRespond = (call) =>
      call.name === 'get_trip' ? raised('not_found', 404) : reads(DETAIL)(call);
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await readyAccept();
    expect(screen.queryByTestId('request.map')).toBeNull();
  });

  it('sends the late risk acknowledged only after Accept anyway', async () => {
    mockQuote = () => Promise.resolve({ data: quoteAnswer(QUOTE_ID, true), error: null });
    mockRespond = reads(DETAIL, () => ok({ outcome: 'accepted', booking_id: BOOKING_ID }));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    const accept = await readyAccept();
    await fireEvent.press(accept);
    expect(answered('accept_ride_request')).toHaveLength(0);
    await fireEvent.press(await screen.findByRole('button', { name: 'Accept anyway' }));
    await waitFor(() => expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`));
    expect(answered('accept_ride_request')[0]?.args).toMatchObject({ p_ack_late_risk: true });
  });

  it.each(['expired', 'unavailable'])(
    'an accept that comes back %s shows the closed state, with no Accept to press again',
    async (outcome) => {
      mockRespond = reads(DETAIL, () => ok({ outcome }));
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      const accept = await readyAccept();
      await fireEvent.press(accept);
      expect(await screen.findByTestId('request.closed')).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
      expect(answered('accept_ride_request')).toHaveLength(1);
      expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
    },
  );

  it('route_changed asks for a new quote and stays: the driver answers on the new numbers', async () => {
    mockRespond = reads(DETAIL, () => raised('route_changed'));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    const accept = await readyAccept();
    await fireEvent.press(accept);
    expect(await screen.findByText(/This trip changed while you were looking/)).toBeOnTheScreen();
    await waitFor(() => expect(mockQuotes).toHaveLength(2));
    expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
  });

  it("the requester's name opens their person card", async () => {
    mockRespond = reads(DETAIL, () => ok({}));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Maya Khoury, Verified, asks for a seat' }),
    );
    await waitFor(() => expect(rendered.getPathname()).toBe(`/person/${MAYA.id}`));
    // With the trip, so a driver's card can show its car (05 M35).
    expect(rendered.getSearchParams()['context']).toMatch(/^trip:[0-9a-f-]{36}$/u);
    expect(await screen.findByTestId('person-stub')).toBeOnTheScreen();
  });

  it('the name does nothing while an answer is on its way, so the answer still leaves this page', async () => {
    let release: (() => void) | undefined;
    mockRespond = reads(DETAIL, () => {
      return new Promise((resolve) => {
        release = () =>
          resolve({
            data: { outcome: 'accepted', booking_id: BOOKING_ID },
            error: null,
            status: 200,
          });
      });
    });
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await fireEvent.press(await readyAccept());
    await waitFor(() => expect(release).toBeDefined());
    await fireEvent.press(
      screen.getByRole('button', { name: 'Maya Khoury, Verified, asks for a seat' }),
    );
    expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
    await act(async () => {
      release?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`));
  });

  it('declines, then goes back to the Requests tab with one decline sent', async () => {
    mockRespond = reads(DETAIL, () => ok({ request_id: REQUEST_ID, status: 'declined' }));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    const decline = await screen.findByRole('button', { name: 'Decline' });
    await fireEvent.press(decline);
    await fireEvent.press(decline);
    await waitFor(() => expect(rendered.getPathname()).toBe('/requests'));
    expect(answered('decline_ride_request')).toHaveLength(1);
    expect(answered('decline_ride_request')[0]?.args).toEqual({
      p_request_id: REQUEST_ID,
      p_client_request_id: '00000001-0000-4000-8000-000000000000',
    });
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
  });

  it.each([
    ['invalid_state', 'Decline'],
    ['trip_full', 'Accept'],
    ['not_found', 'Accept'],
  ])('%s refused to a press of %s shows the closed state', async (code, button) => {
    mockRespond = reads(DETAIL, () => raised(code));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await readyAccept();
    await fireEvent.press(screen.getByRole('button', { name: button }));
    expect(await screen.findByTestId('request.closed')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
  });

  it('keeps a weekly request open when its weekly trip is gone, says why, and lets the driver decline (B37)', async () => {
    mockRespond = reads({ ...DETAIL, scope: 'weekly' }, () =>
      raised('invalid_state', 409, { field: 'series', state: 'ended' }),
    );
    await Promise.resolve(renderRequest());
    await readyAccept();
    await fireEvent.press(screen.getByRole('button', { name: 'Accept' }));
    expect(await screen.findByText(/no longer repeats weekly on this day/)).toBeOnTheScreen();
    expect(screen.queryByTestId('request.closed')).toBeNull();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeOnTheScreen();
  });

  it.each([
    ['Decline', 'Accept', 'decline_ride_request', 'accept_ride_request'],
    ['Accept', 'Decline', 'accept_ride_request', 'decline_ride_request'],
  ])('%s and %s pressed together send only the first', async (first, second, sent, held) => {
    mockRespond = reads(DETAIL, () => new Promise<Answer>(() => undefined));
    await Promise.resolve(renderRequest());
    await readyAccept();
    const one = screen.getByRole('button', { name: first });
    const two = screen.getByRole('button', { name: second });
    // Both presses before React renders the first one's busy state.
    await act(async () => {
      void fireEvent.press(one);
      void fireEvent.press(two);
      await Promise.resolve();
    });
    expect(answered(sent)).toHaveLength(1);
    expect(answered(held)).toHaveLength(0);
  });

  it('a refused decline shows its error and stays; a new accept clears it', async () => {
    mockRespond = reads(DETAIL, (call) =>
      call.name === 'decline_ride_request' ? raised('rate_limited', 429) : raised('route_changed'),
    );
    await Promise.resolve(renderRequest());
    const accept = await readyAccept();
    await fireEvent.press(screen.getByRole('button', { name: 'Decline' }));
    expect(await screen.findByText(/Too many actions in a short time/)).toBeOnTheScreen();
    await fireEvent.press(accept);
    expect(await screen.findByText(/This trip changed while you were looking/)).toBeOnTheScreen();
    expect(screen.queryByText(/Too many actions in a short time/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeOnTheScreen();
  });

  it('a passenger short of their share is said, and the request stays to answer (X6)', async () => {
    mockRespond = reads(DETAIL, () => ok({ outcome: 'insufficient_funds' }));
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    await fireEvent.press(await readyAccept());
    expect(await screen.findByText(/test wallet balance is too low/)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Accept' })).toBeOnTheScreen();
    expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
  });

  it.each([
    ['accepted', { ...DETAIL, status: 'accepted', decided_at: '2026-12-17T04:00:00+00:00' }],
    ['expired', { ...DETAIL, status: 'expired', decided_at: '2026-12-17T04:00:00+00:00' }],
    ['an invite that is accepted', { ...INVITE, status: 'accepted', decided_at: T('04:00') }],
    ['an invite that is withdrawn', { ...INVITE, status: 'withdrawn', decided_at: T('04:00') }],
  ])('a request that is %s shows the closed state and asks no quote', async (_name, detail) => {
    mockRespond = reads(detail);
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    expect(await screen.findByTestId('request.closed')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
    expect(mockQuotes).toHaveLength(0);
    // No answer to give, so no trip is read for a map.
    expect(answered('get_trip')).toHaveLength(0);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to requests' }));
    await waitFor(() => expect(rendered.getPathname()).toBe('/requests'));
  });

  it('a failed read shows Try again and Get help, then the request', async () => {
    mockRespond = () => raised('rate_limited', 429);
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    const retry = await screen.findByRole('button', { name: 'Try again' });
    mockRespond = reads(DETAIL);
    await fireEvent.press(retry);
    expect(
      await screen.findByRole('button', { name: 'Maya Khoury, Verified, asks for a seat' }),
    ).toBeOnTheScreen();
  });

  describe('an invite to me', () => {
    // trip-quote's answer in mode invite: the numbers of the card and nothing to draw (S0-96).
    beforeEach(() => {
      mockQuote = () =>
        Promise.resolve({
          data: {
            quote_id: QUOTE_ID,
            expires_at: FUTURE,
            route_version: 1,
            detour_s: 240,
            pickup_window: { from: '2026-12-18T05:29:00.000Z', to: '2026-12-18T05:33:00.000Z' },
            arrival_at: '2026-12-18T06:20:00.000Z',
            latest_arrival_at: '2026-12-18T06:30:00.000Z',
            breaks_promise: false,
            late_by_s: 0,
            estimated: false,
          },
          error: null,
        });
    });

    it("the sender's name opens their person card", async () => {
      mockRespond = reads(INVITE);
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      await fireEvent.press(await screen.findByRole('button', { name: 'Maya Khoury invites you' }));
      await waitFor(() => expect(rendered.getPathname()).toBe(`/person/${MAYA.id}`));
    });

    it('says the most the seat would cost, from the server (x3 §4.2)', async () => {
      const answers = reads(INVITE);
      mockRespond = (call) =>
        call.name === 'get_trip_prices'
          ? ok([
              {
                trip_id: TRIP_ID,
                state: 'priced',
                per_seat_minor: 165,
                per_seat_lbp: null,
                my_locked_minor: 145,
                my_final_minor: null,
              },
            ])
          : answers(call);
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      expect(await screen.findByText('at most US$1.45')).toBeOnTheScreen();
      expect(screen.getByText('Indicative amount: no payment in the app yet')).toBeOnTheScreen();
      expect(answered('get_trip_prices')[0]?.args).toEqual({ p_trip_ids: [TRIP_ID] });
    });

    it('shows no cost share line when the server has none (cost sharing off)', async () => {
      const answers = reads(INVITE);
      mockRespond = (call) => (call.name === 'get_trip_prices' ? ok([]) : answers(call));
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      await screen.findByRole('button', { name: 'Maya Khoury invites you' });
      await waitFor(() => expect(answered('get_trip_prices')).toHaveLength(1));
      expect(screen.queryByTestId('request.cost_share')).toBeNull();
    });

    it("asks the passenger's invite quote, accepts with its id and never the late-risk answer, then opens the trip", async () => {
      mockRespond = reads(INVITE, () => ok({ outcome: 'accepted', booking_id: BOOKING_ID }));
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      expect(
        await screen.findByRole('button', { name: 'Maya Khoury invites you' }),
      ).toBeOnTheScreen();
      const accept = await readyAccept();
      expect(mockQuotes).toHaveLength(1);
      expect(mockQuotes[0]?.body).toEqual({ mode: 'invite', request_id: REQUEST_ID });
      // The server's window, 05:29 – 05:33 UTC, is 07:29 – 07:33 in Beirut (UTC+2 in December); the promise is 08:30.
      expect(screen.getByText(/Pickup 07:29.+07:33 · arrives by 08:30/u)).toBeOnTheScreen();
      await fireEvent.press(accept);
      await fireEvent.press(accept);
      await waitFor(() => expect(rendered.getPathname()).toBe(`/trip/${TRIP_ID}`));
      expect(answered('accept_ride_request')).toHaveLength(1);
      expect(answered('accept_ride_request')[0]?.args).toEqual({
        p_request_id: REQUEST_ID,
        p_route_quote_id: QUOTE_ID,
        p_ack_late_risk: false,
        p_client_request_id: '00000001-0000-4000-8000-000000000000',
      });
      // No map: the driver's trip is not read for a passenger's invite.
      expect(answered('get_trip')).toHaveLength(0);
    });

    it('an accept that comes back invite_stale shows the invite closed, with its own words', async () => {
      mockRespond = reads(INVITE, () => ok({ outcome: 'invite_stale' }));
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      await fireEvent.press(await readyAccept());
      expect(
        await screen.findByText(/The trip changed, so this invite is no longer open/),
      ).toBeOnTheScreen();
      expect(screen.queryByRole('button', { name: 'Accept' })).toBeNull();
      expect(answered('accept_ride_request')).toHaveLength(1);
      expect(rendered.getPathname()).toBe(`/request/${REQUEST_ID}`);
    });

    it.each(['expired', 'unavailable'])(
      'an accept that comes back %s shows the closed state',
      async (outcome) => {
        mockRespond = reads(INVITE, () => ok({ outcome }));
        const rendered = renderRequest();
        await Promise.resolve(rendered);
        await fireEvent.press(await readyAccept());
        expect(await screen.findByText('This request is no longer open.')).toBeOnTheScreen();
      },
    );

    it('declines without waiting for a quote, then goes back to the Requests tab', async () => {
      mockQuote = () => new Promise(() => undefined);
      mockRespond = reads(INVITE, () => ok({ request_id: REQUEST_ID, status: 'declined' }));
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      await fireEvent.press(await screen.findByRole('button', { name: 'Decline' }));
      await waitFor(() => expect(rendered.getPathname()).toBe('/requests'));
      expect(answered('decline_ride_request')).toHaveLength(1);
      expect(answered('accept_ride_request')).toHaveLength(0);
    });

    it('a refused quote keeps Accept off and shows Try again, which asks once more', async () => {
      mockQuote = () => Promise.resolve({ data: null, error: new TypeError('offline') });
      mockRespond = reads(INVITE);
      const rendered = renderRequest();
      await Promise.resolve(rendered);
      const retry = await screen.findByRole('button', { name: 'Try again' });
      expect(screen.getByRole('button', { name: 'Accept' })).toBeDisabled();
      await fireEvent.press(retry);
      await waitFor(() => expect(mockQuotes).toHaveLength(2));
    });
  });
});

describe('RequestRoute (M29): what a screen reader hears after an answer (05 §14 4.1.3)', () => {
  const said: string[] = [];
  beforeEach(() => {
    said.length = 0;
    jest.replaceProperty(Platform, 'OS', 'ios');
    jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation((words) => void said.push(words));
  });
  afterEach(() => jest.restoreAllMocks());

  const answer = async (detail: unknown, write: () => Promise<Answer>) => {
    mockRespond = reads(detail, write);
    const rendered = renderRequest();
    await Promise.resolve(rendered);
    const accept = await readyAccept();
    said.length = 0;
    await fireEvent.press(accept);
    // Wrapped: the render result is a thenable, which an async return would unwrap and lose the router's helpers.
    return { router: rendered };
  };

  it('says an accepted request, as the page leaves for the trip', async () => {
    const { router } = await answer(DETAIL, () =>
      ok({ outcome: 'accepted', booking_id: BOOKING_ID }),
    );
    await waitFor(() => expect(router.getPathname()).toBe(`/trip/${TRIP_ID}`));
    expect(said).toContain('Request accepted');
  });

  it('says that the request is no longer open', async () => {
    await answer(DETAIL, () => raised('invalid_state'));
    await screen.findByText('This request is no longer open.');
    expect(said).toContain('This request is no longer open.');
  });
});

// B77 (G-X4): the counts the read carries reach the screen, for a request and for an invite.
describe('RequestRoute: reliability counts', () => {
  const counted = {
    ...MAYA,
    verified: true,
    reliability: { late_cancellations: 0, no_shows: 2, late_arrivals: 1 },
  };

  it.each([
    ['request', DETAIL],
    ['invite', INVITE],
  ])('passes them from the read to the screen (%s)', async (_kind, detail) => {
    mockRespond = reads({ ...detail, other_member: counted }, () => ok({}));
    await Promise.resolve(renderRequest());
    expect(await screen.findByText('2 no-shows')).toBeOnTheScreen();
    expect(screen.getByText('1 late arrival')).toBeOnTheScreen();
  });
});
