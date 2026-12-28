// The publish pages wired to the server (05 M16, M19, M20, M21, M38; S0-100, S0-103; B28 part 2b). One draft
// (PublishDraftProvider, memory only, 05 M16 Purpose) runs through the pages: M16 takes the campus passed in the
// link once the active campuses have it, opens M17 with the purpose, direction and campus, and takes the point
// M17 hands back when the page is shown again; M19's Next goes to the review; the review asks a fresh quote,
// sends publish_trip with the quote, the form and one key, and moves to M21; live_consent_required opens M38,
// whose Share my location records the notice shown and publishes again with the same key;
// driver_attestation_required opens M08; another refusal is a snackbar with its sentence. M21's Done opens the
// trip's page (M26) and Add the return trip starts M16 again from the campus to the same point, the time
// empty. The Supabase client is a fake that answers as postgrest-js does; the quote, the campus list and the
// notice are fakes; the persona's point and the campus are fixtures. Queried by role and name. Then what goes
// wrong (B28 fixes): a publish whose answer was lost, a campus closed meanwhile, a refused or failed quote, no
// campus yet and a campus list that cannot be read.
import type { Campus, LegalDocument } from '@cousj/api-client';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, BackHandler, Platform } from 'react-native';
import {
  createElement,
  Fragment,
  useEffect,
  useImperativeHandle,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { putPinResult, takePinResult } from '../../../lib/pin-result';
import { renderWithI18n } from '../../../test/render';
import { initialPublishForm, type PublishForm } from '../form';
import { PublishDraftProvider, usePublishDraft } from '../PublishDraftProvider';
import type { PublishQuoter } from '../quote';
import { PublishDoneRoute } from '../screens/PublishDoneRoute';
import { PublishReviewRoute } from '../screens/PublishReviewRoute';
import { PublishRouteRoute } from '../screens/PublishRouteRoute';
import { PublishSeatsRoute } from '../screens/PublishSeatsRoute';
import { formatDate } from '../../../lib/time';

// The notifications sheet is the push lane's (its own suites prove when it opens); here only that the page draws it.
type PromptProps = { show: boolean; context: string; onVisibleChange?: (open: boolean) => void };
const mockPrompt = jest.fn<undefined, [PromptProps]>();
/** Set by a test to draw the sheet as open. */
let mockPromptOpen = false;
jest.mock('../../notifications/NotificationsPromptHost', () => ({
  NotificationsPromptHost: (props: PromptProps) => {
    mockPrompt(props);
    const { onVisibleChange } = props;
    jest.requireActual<typeof import('react')>('react').useEffect(() => {
      if (mockPromptOpen) onVisibleChange?.(true);
    }, [onVisibleChange]);
    return null;
  },
}));

type Answer = { data: unknown; error: unknown; status: number };
type Call = { name: string; args: unknown; signal: AbortSignal };

const mockCalls: Call[] = [];
let mockRespond: (call: Call) => Promise<Answer>;
/** The keys Publish takes, when a test tells them apart; else the one below. */
let mockKeys: string[] = [];
const mockRetryCampuses = jest.fn();
let mockPreview: unknown = null;
const mockPreviews: unknown[] = [];
/** False while another page of the stack covers the one drawn. */
let mockFocused = true;
let mockCampuses: object;
const mockPush = jest.fn<undefined, [unknown]>();
const mockReplace = jest.fn<undefined, [unknown]>();
const mockBack = jest.fn<undefined, []>();
const mockDismissAll = jest.fn<undefined, []>();
/** Every move, in order. */
const mockMoves: string[] = [];
let mockParams: Record<string, string> = {};
let mockCampusPoints:
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; points: object[] };
let mockNotice: { status: 'ready'; document: LegalDocument } | { status: 'loading' };

function MockBottomSheetModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(Fragment, null, children);
}
// The legal feature's index also holds M66's route, which reaches the boot's cache: not used here.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockBottomSheetModal,
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: (signal: AbortSignal) => {
        // The review's cost share read (x3 §4.2), beside the publish calls these tests list.
        if (name === 'preview_seat_share') {
          mockPreviews.push(args);
          return Promise.resolve({ data: mockPreview, error: null, status: 200 });
        }
        const call = { name, args, signal };
        mockCalls.push(call);
        return mockRespond(call);
      },
    }),
  }),
}));
jest.mock('../../legal', () => ({
  ...jest.requireActual<object>('../../legal'),
  useLegalDocument: () => ({ query: mockNotice, retry: jest.fn() }),
}));
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({
    query: mockCampuses,
    retry: mockRetryCampuses,
  }),
  useCampusPoints: () => mockCampusPoints,
}));
// M20's map is the map lane's: here only what the page hands it.
const mockMap = jest.fn<undefined, [{ data: unknown }]>();
jest.mock('../../../map', () => ({
  TripRouteMap: (props: { data: unknown }) => {
    mockMap(props);
    const { View } = jest.requireActual<typeof import('react-native')>('react-native');
    const react = jest.requireActual<typeof import('react')>('react');
    return react.createElement(View, { testID: 'm20-map' });
  },
}));
// M19's car row (B57) reads the driver's cars: off unless a test says, so no call joins the count.
let mockCars: object = { status: 'off' };
const mockCarsRetry = jest.fn();
let mockFlag = 'on';
let mockPricing = 'off';
jest.mock('../../../lib/feature-flags', () => ({
  useFeatureFlag: (name: string) => ({
    state: name === 'pricing' ? mockPricing : mockFlag,
    retry: jest.fn(),
  }),
}));
jest.mock('../../vehicles', () => ({
  ...jest.requireActual<object>('../../vehicles'),
  useMyVehicles: () => ({ state: mockCars, retry: mockCarsRetry }),
}));
jest.mock('expo-crypto', () => ({
  ...jest.requireActual<object>('expo-crypto'),
  randomUUID: () => mockKeys.shift() ?? '7f9c2b1e-4a3d-4e5f-8a6b-9c0d1e2f3a4b',
}));
// The real expo-router (the theme uses it), with a router whose moves the tests read; a focus effect runs
// as the page is drawn.
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    push: mockPush,
    replace: (to: unknown) => {
      mockMoves.push(`replace ${String(to)}`);
      mockReplace(to);
    },
    back: mockBack,
    canGoBack: () => true,
    canDismiss: () => true,
    dismissAll: () => {
      mockMoves.push('dismissAll');
      mockDismissAll();
    },
  }),
  useLocalSearchParams: () => mockParams,
  useIsFocused: () => mockFocused,
  useFocusEffect: (effect: () => void) => {
    jest.requireActual<typeof import('react')>('react').useEffect(effect, [effect]);
  },
}));

const IDEMPOTENCY = '7f9c2b1e-4a3d-4e5f-8a6b-9c0d1e2f3a4b';
const KEYS = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
const TRIP_ID = '3c2b1a09-8f7e-4d6c-9b5a-4e3d2c1b0a9f';
const QUOTE_ID = '5e4d3c2b-1a09-4f8e-8d7c-6b5a4e3d2c1b';
const mockCampus: Campus = {
  id: '0b5a3c1e-7d2f-4e8a-9c6b-1f2e3d4c5b6a',
  code: 'CST',
  name: 'Campus des sciences et technologies',
  short_name: 'CST Mar Roukoz',
  aliases: ['Mar Roukoz'],
  address: 'Mkalles, Mar Roukoz',
  sort: 1,
};
const NOTICE: LegalDocument = {
  kind: 'live_location_notice',
  version: 'live_location@v2',
  title: 'Live location',
  bodyMd: 'To offer rides, you share your live location while you drive.',
  publishedAt: '2026-12-01T08:00:00Z',
};

// Tomorrow 07:30 to the campus by 08:10, Beirut (UTC+2 in December).
const TOMORROW = new Date(Date.now() + 24 * 3600_000);
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(TOMORROW);
const filled = (patch: Partial<PublishForm> = {}): PublishForm => ({
  ...initialPublishForm(new Date(), mockCampus.id),
  direction: 'to_campus',
  place: { label: 'Zouk Mosbeh, main road', lat: 33.97512, lng: 35.61234 },
  day: DAY,
  leaveAt: '07:30',
  arriveBy: '08:10',
  ...patch,
});
const DEPARTURE = new Date(`${DAY}T07:30:00+02:00`).toISOString();
const SERIES_ID = '9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
// DAY's weekday, 1 = Monday … 7 = Sunday, and in words, as the review and M21 name it.
const ISO_WEEKDAY = new Date(`${DAY}T12:00:00Z`).getUTCDay() || 7;
const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long' }).format(
  new Date(`${DAY}T12:00:00Z`),
);
const weekdayLabel = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
}).format(new Date(`${DAY}T12:00:00Z`));

const quoter = jest.fn<ReturnType<PublishQuoter>, Parameters<PublishQuoter>>();
const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
const raised = (code: string, status: number, detail: object = {}): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: JSON.stringify(detail) },
  status,
});
const published = ok({ series_id: null, trip_ids: [TRIP_ID], first_departure_at: DEPARTURE });

/** Each draft the probe saw, for the return trip. */
const probe = jest.fn<undefined, [PublishForm]>();
const seen = () => probe.mock.lastCall?.[0] ?? null;
function DraftProbe() {
  const { form } = usePublishDraft();
  probe(form);
  return null;
}

/** Whether the screen reader is kept off this node (07 a11y-annotations P9). */
function behindHidden(node: ReturnType<typeof screen.getByRole>): boolean {
  for (let n: typeof node | null = node; n !== null; n = n.parent) {
    if (n.props['importantForAccessibility'] === 'no-hide-descendants') return true;
  }
  return false;
}

function renderIn(page: ReactNode, initialForm?: PublishForm) {
  return renderWithI18n(
    <PublishDraftProvider quoter={quoter} initialForm={initialForm}>
      {page}
      <DraftProbe />
    </PublishDraftProvider>,
  );
}

const sent = () => mockCalls.map(({ name, args }) => ({ name, args }));

beforeEach(() => {
  mockKeys = [];
  mockPreview = null;
  mockPreviews.length = 0;
  mockFocused = true;
  mockRetryCampuses.mockClear();
  mockCampuses = { status: 'ready', campuses: [mockCampus] };
  mockCalls.length = 0;
  mockRespond = () => Promise.resolve(published);
  mockPush.mockClear();
  mockReplace.mockClear();
  mockBack.mockClear();
  mockDismissAll.mockClear();
  mockMoves.length = 0;
  mockParams = {};
  mockCars = { status: 'off' };
  mockFlag = 'on';
  mockPricing = 'off';
  mockNotice = { status: 'ready', document: NOTICE };
  mockMap.mockClear();
  mockCampusPoints = {
    status: 'ready',
    points: [
      {
        id: mockCampus.id,
        code: mockCampus.code,
        shortName: mockCampus.short_name,
        at: { lat: 33.98, lng: 35.62 },
      },
    ],
  };
  probe.mockClear();
  quoter.mockReset();
  quoter.mockResolvedValue({
    data: {
      quoteId: QUOTE_ID,
      durationS: 22 * 60,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      route: null,
    },
    error: null,
  });
});

describe('M16 wired', () => {
  it('takes the campus of the link once the active campuses have it', async () => {
    mockParams = { campus: mockCampus.id };
    await renderIn(<PublishRouteRoute />);
    await waitFor(() => expect(seen()?.campusId).toBe(mockCampus.id));
  });

  it('ignores a campus of the link that is not an active one', async () => {
    mockParams = { campus: '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a' };
    await renderIn(<PublishRouteRoute />);
    expect(seen()?.campusId).toBeNull();
  });

  it('offers the recent campuses first in the campus picker (05 M16)', async () => {
    mockRespond = (call) =>
      Promise.resolve(
        call.name === 'get_my_recent_campuses'
          ? ok([{ campus_id: mockCampus.id, last_chosen_at: '2026-12-01T08:00:00Z' }])
          : published,
      );
    await renderIn(<PublishRouteRoute />, filled());
    await fireEvent.press(
      screen.getByRole('button', { name: 'To CST Mar Roukoz. Change the campus' }),
    );
    expect(
      await screen.findByRole('radio', { name: 'CST Mar Roukoz, Mkalles, Mar Roukoz, recent' }),
    ).toBeOnTheScreen();
  });

  it('opens M17 with the purpose, the direction and the campus', async () => {
    await renderIn(<PublishRouteRoute />, filled({ place: null }));
    await fireEvent.press(
      screen.getByRole('button', { name: 'Where do you start? Choose the point' }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/pin',
      params: { purpose: 'departure', direction: 'to_campus', campus: mockCampus.id },
    });
  });

  it("drops a point handed back for the other direction's purpose", async () => {
    putPinResult('destination', { lat: 33.9, lng: 35.6, label: 'Jounieh' });
    await renderIn(<PublishRouteRoute />, filled({ place: null }));
    expect(seen()?.place).toBeNull();
    expect(takePinResult('destination')).toBeNull();
  });

  it('takes the point M17 handed back when the page is shown again', async () => {
    putPinResult('departure', { lat: 33.975123, lng: 35.612344, label: 'Zouk Mosbeh, main road' });
    await renderIn(<PublishRouteRoute />, filled({ place: null }));
    expect(seen()?.place).toEqual({
      label: 'Zouk Mosbeh, main road',
      lat: 33.97512,
      lng: 35.61234,
    });
  });

  it('asks a quote for the campus, the direction, the point and the departure', async () => {
    await renderIn(<PublishRouteRoute />, filled());
    await waitFor(() => expect(quoter).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(quoter.mock.calls[0]?.[0]).toEqual({
      campusId: mockCampus.id,
      direction: 'to_campus',
      point: { lat: 33.97512, lng: 35.61234 },
      departureAt: new Date(DEPARTURE),
    });
  });

  it('goes to M19 with Next', async () => {
    await renderIn(<PublishRouteRoute />, filled());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled(), {
      timeout: 2000,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(mockPush).toHaveBeenCalledWith('/publish/seats');
  });
});

describe('M19 wired', () => {
  it('goes to the review with Next', async () => {
    await renderIn(<PublishSeatsRoute />, filled());
    await fireEvent.press(screen.getByRole('button', { name: 'Next' }));
    expect(mockPush).toHaveBeenCalledWith('/publish/review');
  });

  // x3-pricing-impact §4.2: the cost share row, drawn from preview_seat_share.
  const car = {
    id: 'car-1',
    make: 'Zephyrine',
    model: 'Moulin',
    modelYear: 2021,
    category: 'family_sedan',
  };
  const cars = (list: object[]) => ({ status: 'ready', cars: list });
  const mine = cars([{ ...car, colour: 'grey', isDefault: true }]);

  it('says the cost share per seat, and that it drops as more join', async () => {
    mockCars = mine;
    mockPreview = { state: 'priced', per_seat_minor: 165, per_seat_lbp: 147000 };
    await renderIn(<PublishSeatsRoute />, filled());
    expect(await screen.findByText('US$1.65 per seat')).toBeOnTheScreen();
    expect(screen.getByText('Drops as more join')).toBeOnTheScreen();
    expect(screen.getByText('Indicative amount: no payment in the app yet')).toBeOnTheScreen();
    expect(mockPreviews.at(-1)).toEqual({
      p_route_quote_id: QUOTE_ID,
      p_vehicle_id: 'car-1',
      p_departure_at: DEPARTURE,
    });
  });

  it('opens the price sheet from the row and keeps a lower amount (05 M19)', async () => {
    mockCars = mine;
    mockPreview = { state: 'priced', per_seat_minor: 165, per_seat_lbp: 147000 };
    await renderIn(<PublishSeatsRoute />, filled());
    await fireEvent.press(await screen.findByRole('button', { name: /US\$1\.65 per seat/ }));
    expect(
      await screen.findByText('Suggested US$1.65 with 1 passenger. It drops as more join.'),
    ).toBeOnTheScreen();
    const field = screen.getByLabelText('Per seat (up to US$1.65)');
    await fireEvent.changeText(field, '1.70');
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(screen.getByText('Enter US$1.00 to US$1.65, in steps of 5 cents')).toBeOnTheScreen();
    await fireEvent.changeText(field, '1.50');
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(await screen.findByText('US$1.50 per seat')).toBeOnTheScreen();
  });

  it('makes the ride free from the sheet, and shares the cost again', async () => {
    mockCars = mine;
    mockPreview = { state: 'priced', per_seat_minor: 165, per_seat_lbp: 147000 };
    await renderIn(<PublishSeatsRoute />, filled());
    await fireEvent.press(await screen.findByRole('button', { name: /US\$1\.65 per seat/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Free' }));
    await fireEvent.press(await screen.findByRole('button', { name: /^Free/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Share the cost' }));
    expect(await screen.findByText('US$1.65 per seat')).toBeOnTheScreen();
  });

  it('opens "How is this calculated?" from the sheet and comes back (05 M19, M57)', async () => {
    mockCars = mine;
    mockPreview = {
      state: 'priced',
      per_seat_minor: 165,
      per_seat_lbp: 147000,
      breakdown: {
        driver_mode: 'auto',
        passengers: 1,
        distance_m: 12000,
        energy_per_100km: 6.5,
        energy_unit: 'l',
        price_lbp_per_20l: 1500000,
        peak_factor: 1,
        fx_lbp_per_usd: 89500,
        energy_cost_lbp: 58500,
        driver_weight: 1,
        minimum_applied: false,
      },
    };
    await renderIn(<PublishSeatsRoute />, filled());
    await fireEvent.press(await screen.findByRole('button', { name: /US\$1\.65 per seat/ }));
    await fireEvent.press(await screen.findByRole('button', { name: 'How is this calculated?' }));
    expect(screen.getByText('Zephyrine Moulin 2021')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    // The page's own back arrow has the same name.
    const sheet = within(screen.getByTestId('publish-price-sheet'));
    await fireEvent.press(sheet.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Done' })).toBeOnTheScreen();
  });

  it('promises no fall with one seat', async () => {
    mockCars = mine;
    mockPreview = { state: 'priced', per_seat_minor: 165, per_seat_lbp: null };
    await renderIn(<PublishSeatsRoute />, filled({ seats: 1 }));
    expect(await screen.findByText('US$1.65 per seat')).toBeOnTheScreen();
    expect(screen.queryByText('Drops as more join')).toBeNull();
  });

  it('asks a driver with no car to add one, and says Free', async () => {
    mockCars = cars([]);
    mockPreview = { state: 'unavailable', per_seat_minor: 0, per_seat_lbp: 0 };
    await renderIn(<PublishSeatsRoute />, filled());
    expect(await screen.findByText('Add a car to share the cost')).toBeOnTheScreen();
    expect(screen.getByText('Free')).toBeOnTheScreen();
  });

  it.each([
    ['free', 'Free'],
    ['unavailable', 'Free (cost share not available)'],
  ])('says a %s seat of a driver with a car', async (state, line) => {
    mockCars = mine;
    mockPreview = { state, per_seat_minor: 0, per_seat_lbp: 0 };
    await renderIn(<PublishSeatsRoute />, filled());
    expect(await screen.findByText(line)).toBeOnTheScreen();
    expect(screen.queryByText('Add a car to share the cost')).toBeNull();
  });

  it('drops the old answer while the cars are read again, as after "Add a car"', async () => {
    mockCars = cars([]);
    mockPreview = { state: 'unavailable', per_seat_minor: 0, per_seat_lbp: 0 };
    await renderIn(<PublishSeatsRoute />, filled());
    expect(await screen.findByText('Add a car to share the cost')).toBeOnTheScreen();
    // Coming back from the car form an empty list reads as loading again; a seat change draws the page anew.
    mockCars = { status: 'loading' };
    await fireEvent.press(screen.getByRole('button', { name: /fewer|remove|decrease/i }));
    expect(screen.queryByTestId('publish-cost-share')).toBeNull();
  });

  it('draws no row while cost sharing is off', async () => {
    mockCars = mine;
    await renderIn(<PublishSeatsRoute />, filled());
    await waitFor(() => expect(mockPreviews.length).toBeGreaterThan(0));
    expect(screen.queryByText('Indicative amount: no payment in the app yet')).toBeNull();
  });
});

describe('M20 wired', () => {
  const publish = () => screen.getByRole('button', { name: 'Publish' });

  it("draws the quote's route on a small map, from the driver's start to the campus", async () => {
    quoter.mockResolvedValue({
      data: {
        quoteId: QUOTE_ID,
        durationS: 22 * 60,
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        route: '_p~iF~ps|U_ulLnnqC_mqNvxq`@',
      },
      error: null,
    });
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() =>
      expect(mockMap).toHaveBeenLastCalledWith({
        data: {
          parts: [
            [
              { lat: 38.5, lng: -120.2 },
              { lat: 40.7, lng: -120.95 },
              { lat: 43.252, lng: -126.453 },
            ],
          ],
          departure: { lat: 33.97512, lng: 35.61234 },
          stops: [],
          campus: { at: { lat: 33.98, lng: 35.62 }, code: mockCampus.code },
        },
      }),
    );
  });

  it('keeps the map up while Publish asks a new quote for an expired one', async () => {
    const route = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
    const expired = new Date(Date.now() - 60_000).toISOString();
    quoter.mockResolvedValueOnce({
      data: { quoteId: QUOTE_ID, durationS: 1320, expiresAt: expired, route },
      error: null,
    });
    // The second ask never answers while the test looks: the quote state is loading, as it is in a slow re-ask.
    quoter.mockImplementationOnce(() => new Promise(() => undefined));
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() => expect(screen.getByTestId('m20-map')).toBeOnTheScreen());
    await fireEvent.press(publish());
    await waitFor(() => expect(quoter).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('m20-map')).toBeOnTheScreen();
  });

  it('leaves the map out while the quote has no route', async () => {
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() => expect(quoter).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId('m20-map')).toBeNull();
  });

  it("leaves the map out when the quote's route does not decode", async () => {
    quoter.mockResolvedValue({
      data: {
        quoteId: QUOTE_ID,
        durationS: 1320,
        expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        route: '!!not a polyline!!',
      },
      error: null,
    });
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() => expect(quoter).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByTestId('m20-map')).toBeNull();
  });

  it('leaves the map out while the campus points are not read, and the page still publishes', async () => {
    mockCampusPoints = { status: 'error' };
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/publish/done'));
    expect(mockMap).not.toHaveBeenCalled();
  });

  it('publishes the form with the quote and one key, then shows M21 alone in the stack', async () => {
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/publish/done'));
    // Review round 1: back from M21 leaves the flow, never to a review that could publish again.
    expect(mockMoves).toEqual(['dismissAll', 'replace /publish/done']);
    expect(sent()).toEqual([
      {
        name: 'publish_trip',
        args: {
          p_direction: 'to_campus',
          p_campus_id: mockCampus.id,
          p_pin_lat: 33.97512,
          p_pin_lng: 35.61234,
          p_pin_label: 'Zouk Mosbeh, main road',
          p_departure_at: DEPARTURE,
          p_latest_arrival_at: new Date(`${DAY}T08:10:00+02:00`).toISOString(),
          p_seats: 3,
          p_route_quote_id: QUOTE_ID,
          p_client_request_id: IDEMPOTENCY,
        },
      },
    ]);
  });

  it('publishes a free ride for a driver with no car, while cost sharing is on', async () => {
    mockPricing = 'on';
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() => expect(quoter).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(mockCalls.find(({ name }) => name === 'publish_trip')?.args).toMatchObject({
        p_price_mode: 'free',
      }),
    );
    expect(screen.getByText('Free')).toBeOnTheScreen();
  });

  // The server refuses a shared cost for a rejected car, so its driver rides free (B71).
  it('publishes a free ride for a driver whose car was rejected', async () => {
    mockPricing = 'on';
    const car = { id: 'car-1', make: 'Zephyrine', model: 'Moulin', category: 'family_sedan' };
    mockCars = { status: 'ready', cars: [{ ...car, colour: 'grey', isDefault: true }] };
    mockPreview = {
      state: 'unavailable',
      per_seat_minor: 0,
      per_seat_lbp: 0,
      breakdown: { unavailable: 'vehicle_rejected' },
    };
    await renderIn(<PublishReviewRoute />, filled({ vehicleId: 'car-1' }));
    expect(await screen.findByText('Free (cost share not available)')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(mockCalls.find(({ name }) => name === 'publish_trip')?.args).toMatchObject({
        p_price_mode: 'free',
      }),
    );
  });

  // The preview may be slow, fail, or be older than the rejection: the server's refusal says it too.
  it('sends the ride as free after the server refused a shared cost for the car', async () => {
    mockPricing = 'on';
    const car = { id: 'car-1', make: 'Zephyrine', model: 'Moulin', category: 'family_sedan' };
    mockCars = { status: 'ready', cars: [{ ...car, colour: 'grey', isDefault: true }] };
    const answer = mockRespond;
    mockRespond = (call) =>
      (call.args as { p_price_mode?: string }).p_price_mode === 'free'
        ? answer(call)
        : Promise.resolve({
            data: null,
            error: { code: 'PT403', message: 'vehicle_required', details: null, hint: null },
            status: 403,
          });
    await renderIn(<PublishReviewRoute />, filled({ vehicleId: 'car-1' }));
    await waitFor(() => expect(quoter).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('Free')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(mockCalls.filter(({ name }) => name === 'publish_trip').at(-1)?.args).toMatchObject({
        p_price_mode: 'free',
      }),
    );
  });

  it("publishes the driver's own amount", async () => {
    mockPricing = 'on';
    const car = { id: 'car-1', make: 'Zephyrine', model: 'Moulin', category: 'family_sedan' };
    mockCars = { status: 'ready', cars: [{ ...car, colour: 'grey', isDefault: true }] };
    await renderIn(
      <PublishReviewRoute />,
      filled({ vehicleId: 'car-1', price: { mode: 'lowered', capMinor: 150 } }),
    );
    await waitFor(() => expect(quoter).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await waitFor(() =>
      expect(mockCalls.find(({ name }) => name === 'publish_trip')?.args).toMatchObject({
        p_price_mode: 'lowered',
        p_price_cap_minor: 150,
      }),
    );
  });

  it('says the cost share of one seat before publishing (05 M20)', async () => {
    mockPreview = { state: 'priced', per_seat_minor: 165, per_seat_lbp: 147000 };
    await renderIn(<PublishReviewRoute />, filled());
    expect(
      await screen.findByText('US$1.65 · drops if others join · about 147,000 LBP'),
    ).toBeOnTheScreen();
    expect(screen.getByText('Indicative amount: no payment in the app yet')).toBeOnTheScreen();
    expect(mockPreviews).toEqual([
      { p_route_quote_id: QUOTE_ID, p_vehicle_id: null, p_departure_at: DEPARTURE },
    ]);
  });

  it.each([
    ['free', 'Free'],
    ['unavailable', 'Free (cost share not available)'],
  ])('says a %s seat on the review', async (state, line) => {
    mockPreview = { state, per_seat_minor: 0, per_seat_lbp: 0 };
    await renderIn(<PublishReviewRoute />, filled());
    expect(await screen.findByText(line)).toBeOnTheScreen();
  });

  it.each([
    ['on', 'loading'],
    ['loading', 'loading'],
    ['error', 'loading'],
    ['on', 'error'],
  ])('asks no cost share with the flag %s and the cars %s', async (flag, status) => {
    mockFlag = flag;
    mockCars = { status };
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() => expect(quoter).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockPreviews).toEqual([]);
  });

  it("asks for the chosen car's cost share", async () => {
    await renderIn(<PublishReviewRoute />, filled({ vehicleId: 'car-2' }));
    await waitFor(() =>
      expect(mockPreviews).toEqual([
        { p_route_quote_id: QUOTE_ID, p_vehicle_id: 'car-2', p_departure_at: DEPARTURE },
      ]),
    );
  });

  it("asks a weekly trip's cost share for its first departure, not the day picked", async () => {
    // A day already past: the series starts on its next weekday.
    const past = new Date(`${DAY}T12:00:00Z`);
    past.setUTCDate(past.getUTCDate() - 7);
    await renderIn(
      <PublishReviewRoute />,
      filled({ repeat: true, day: past.toISOString().slice(0, 10) }),
    );
    await waitFor(() => expect(mockPreviews).toHaveLength(1));
    const [{ p_departure_at: asked }] = mockPreviews as [{ p_departure_at: string }];
    expect(Date.parse(asked)).toBeGreaterThan(Date.now());
  });

  it('promises no fall in price with one seat', async () => {
    mockPreview = { state: 'priced', per_seat_minor: 165, per_seat_lbp: null };
    await renderIn(<PublishReviewRoute />, filled({ seats: 1 }));
    expect(await screen.findByText('US$1.65')).toBeOnTheScreen();
  });

  it('says nothing of a cost share while it is off', async () => {
    await renderIn(<PublishReviewRoute />, filled());
    await waitFor(() => expect(mockPreviews).toHaveLength(1));
    expect(screen.queryByText('Cost share per seat')).toBeNull();
  });

  // B57 (05 M20): the review names the car the publish sends.
  it('names the chosen car on the review', async () => {
    const car = { make: 'Zephyrine', model: 'Moulin', category: 'family_sedan', colour: 'grey' };
    mockCars = {
      status: 'ready',
      cars: [
        { ...car, id: 'car-1', model: 'Autre' },
        { ...car, id: 'car-2' },
      ],
    };
    await renderIn(<PublishReviewRoute />, filled({ vehicleId: 'car-2' }));
    expect(screen.getByText('Grey Zephyrine Moulin')).toBeOnTheScreen();
  });

  it.each([{ status: 'loading' }, { status: 'error' }])(
    'holds Publish while the chosen car cannot be shown: $status',
    async (state) => {
      mockCars = state;
      await renderIn(<PublishReviewRoute />, filled({ vehicleId: 'car-2' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
      expect(mockCalls.filter(({ name }) => name === 'publish_trip')).toEqual([]);
      expect(screen.queryByTestId('publish-car-error') !== null).toBe(state.status === 'error');
      if (state.status === 'error') {
        await fireEvent.press(screen.getByTestId('publish-car-error'));
        expect(mockCarsRetry).toHaveBeenCalled();
      }
    },
  );

  it.each([{ status: 'ready', cars: [] }, { status: 'off' }])(
    'holds Publish and says so when the chosen car cannot be sent: $status',
    async (state) => {
      mockCars = state;
      await renderIn(<PublishReviewRoute />, filled({ vehicleId: 'car-2' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
      expect(mockCalls.filter(({ name }) => name === 'publish_trip')).toEqual([]);
      expect(screen.getByRole('button', { name: /That car isn't available/ })).toBeOnTheScreen();
    },
  );

  it('takes the default car on the review when Next came before the cars', async () => {
    const car = { make: 'Zephyrine', model: 'Moulin', category: 'compact', colour: 'grey' };
    mockCars = { status: 'ready', cars: [{ ...car, id: 'car-9', isDefault: true }] };
    await renderIn(<PublishReviewRoute />, filled());
    expect(await screen.findByText('Grey Zephyrine Moulin')).toBeOnTheScreen();
    expect(seen()?.vehicleId).toBe('car-9');
  });

  it('leaves the draft alone while a publish is going, though the cars arrive', async () => {
    mockFlag = 'loading';
    mockCars = { status: 'loading' };
    let answer: (value: ReturnType<typeof quoteOf>) => void = () => undefined;
    quoter.mockImplementation(
      () =>
        new Promise((done) => {
          answer = done;
        }),
    );
    await renderIn(<PublishReviewRoute />, filled());
    const car = { make: 'Zephyrine', model: 'Moulin', category: 'compact', colour: 'grey' };
    mockCars = { status: 'ready', cars: [{ ...car, id: 'car-9', isDefault: true }] };
    await fireEvent.press(publish());
    await settleQuote();
    await act(async () => {
      answer(quoteOf(QUOTE_ID, 600_000));
      await Promise.resolve();
    });
    await waitFor(() => expect(mockCalls.map(({ name }) => name)).toContain('publish_trip'));
    const sent = mockCalls.find(({ name }) => name === 'publish_trip')?.args;
    expect(sent).not.toHaveProperty('p_vehicle_id');
    // Nor does the draft change: a retry after a lost answer sends what was sent.
    expect(seen()?.vehicleId).toBeUndefined();
  });

  it('says the cars could not be read when Next came before them', async () => {
    mockCars = { status: 'error' };
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(screen.getByTestId('publish-car-error'));
    expect(mockCarsRetry).toHaveBeenCalled();
  });

  it('holds Publish while a car may still be coming', async () => {
    mockCars = { status: 'loading' };
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    expect(mockCalls.filter(({ name }) => name === 'publish_trip')).toEqual([]);
  });

  // B29 (DS-02): "Every week" publishes a series: the repeat and no one-off time. The quote is the draft's, for
  // the first day at the time of day, so the server finds its first stop leaving at the repeat's time.
  it('publishes a weekly trip with the repeat and no instant', async () => {
    const weekly = ok({ series_id: SERIES_ID, trip_ids: [TRIP_ID], first_departure_at: DEPARTURE });
    mockRespond = () => Promise.resolve(weekly);
    await renderIn(<PublishReviewRoute />, filled({ repeat: true }));
    expect(
      screen.getByText(`${weekdayLabel}, then every ${weekday}`, { exact: false }),
    ).toBeOnTheScreen();
    await fireEvent.press(publish());
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/publish/done'));
    expect(sent()).toEqual([
      {
        name: 'publish_trip',
        args: {
          p_direction: 'to_campus',
          p_campus_id: mockCampus.id,
          p_pin_lat: 33.97512,
          p_pin_lng: 35.61234,
          p_pin_label: 'Zouk Mosbeh, main road',
          p_repeat: {
            weekdays: [ISO_WEEKDAY],
            local_departure_time: '07:30',
            local_latest_arrival_time: '08:10',
            starts_on: DAY,
          },
          p_seats: 3,
          p_route_quote_id: QUOTE_ID,
          p_client_request_id: IDEMPOTENCY,
        },
      },
    ]);
  });

  it('refuses a one-off answer to a weekly publish: nothing is shown as published', async () => {
    mockRespond = () => Promise.resolve(published);
    await renderIn(<PublishReviewRoute />, filled({ repeat: true }));
    await fireEvent.press(publish());
    expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('opens M38 on live_consent_required; Share my location records the notice and publishes again', async () => {
    mockRespond = ({ name }) =>
      Promise.resolve(
        name === 'record_consent'
          ? ok({ purpose: 'live_location', action: 'grant', recorded: true })
          : mockCalls.filter((call) => call.name === 'publish_trip').length === 1
            ? raised('live_consent_required', 409)
            : published,
      );
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    await screen.findByText(NOTICE.bodyMd);
    await fireEvent.press(screen.getByRole('button', { name: 'Share my location' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/publish/done'));
    expect(sent().map(({ name }) => name)).toEqual([
      'publish_trip',
      'record_consent',
      'publish_trip',
    ]);
    expect(sent()[1]?.args).toEqual({
      p_purpose: 'live_location',
      p_text_version: 'live_location@v2',
      p_action: 'grant',
    });
    const keys = mockCalls
      .filter((call) => call.name === 'publish_trip')
      .map((call) => (call.args as { p_client_request_id: string }).p_client_request_id);
    expect(keys).toEqual([IDEMPOTENCY, IDEMPOTENCY]);
  });

  it('hides the review from the screen reader while the consent sheet is over it', async () => {
    mockRespond = () => Promise.resolve(raised('live_consent_required', 409));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    await screen.findByText(NOTICE.bodyMd, { includeHiddenElements: true });
    const behind = screen.getByRole('button', { name: 'Publish', includeHiddenElements: true });
    expect(behindHidden(behind)).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(behindHidden(publish())).toBe(false);
  });

  it('records nothing and publishes nothing more with Not now', async () => {
    mockRespond = () => Promise.resolve(raised('live_consent_required', 409));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    await screen.findByText(NOTICE.bodyMd);
    await fireEvent.press(screen.getByRole('button', { name: 'Not now' }));
    expect(sent().map(({ name }) => name)).toEqual(['publish_trip']);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('opens M08 on driver_attestation_required', async () => {
    mockRespond = () => Promise.resolve(raised('driver_attestation_required', 409));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/driver'));
  });

  it('says to choose the car again when the server refuses it, and reads the cars', async () => {
    mockRespond = () =>
      Promise.resolve(raised('invalid_input', 400, { field: 'vehicle_id', rule: 'not_found' }));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    expect(
      await screen.findByText("That car isn't available. Go back to choose your car."),
    ).toBeOnTheScreen();
    expect(mockCarsRetry).toHaveBeenCalled();
  });

  it('shows another refusal as a snackbar with its sentence', async () => {
    mockRespond = () => Promise.resolve(raised('booking_conflict', 409));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    expect(
      await screen.findByText('This clashes with another trip or ride at the same time.'),
    ).toBeOnTheScreen();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('shows an error when no quote can be had, and sends nothing', async () => {
    quoter.mockResolvedValue({ data: null, error: { code: 'unknown', params: {}, hint: null } });
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(publish());
    expect(await screen.findByText(/Something went wrong/)).toBeOnTheScreen();
    expect(sent()).toEqual([]);
  });
});

describe('M21 wired', () => {
  async function publishThenDone() {
    await renderIn(
      <>
        <PublishReviewRoute />
        <PublishDoneRoute />
      </>,
      filled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await screen.findByText('Your trip is published');
  }

  it('asks the notifications question over the page, as the first-publish sheet (S0-78)', async () => {
    mockPrompt.mockClear();
    await publishThenDone();
    expect(mockPrompt).toHaveBeenCalledWith(
      expect.objectContaining({ show: true, context: 'publish' }),
    );
  });

  it('hides the page from the screen reader while the notifications sheet is over it', async () => {
    mockPromptOpen = true;
    await renderIn(
      <>
        <PublishReviewRoute />
        <PublishDoneRoute />
      </>,
      filled(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await screen.findByText('Your trip is published', { includeHiddenElements: true });
    mockPromptOpen = false;
    const done = screen.getByRole('button', { name: 'Done', includeHiddenElements: true });
    expect(behindHidden(done)).toBe(true);
  });

  it("opens the trip's page with Done", async () => {
    await publishThenDone();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(mockReplace).toHaveBeenLastCalledWith(`/trip/${TRIP_ID}`);
  });

  it("opens the trip's page, then Find passengers on top of it, with Find passengers now", async () => {
    await publishThenDone();
    await fireEvent.press(screen.getByRole('button', { name: 'Find passengers now' }));
    // Replace first, then push: the other order would replace M28 itself and Back would miss the trip.
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockReplace.mock.invocationCallOrder.at(-1)).toBeLessThan(
      mockPush.mock.invocationCallOrder[0] ?? 0,
    );
    expect(mockReplace).toHaveBeenLastCalledWith(`/trip/${TRIP_ID}`);
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/trip/[tripId]/passengers',
      params: { tripId: TRIP_ID },
    });
  });

  it('says a weekly trip repeats, and opens its first trip with Done', async () => {
    mockRespond = () =>
      Promise.resolve(
        ok({ series_id: SERIES_ID, trip_ids: [TRIP_ID], first_departure_at: DEPARTURE }),
      );
    await renderIn(
      <>
        <PublishReviewRoute />
        <PublishDoneRoute />
      </>,
      filled({ repeat: true }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    expect(
      await screen.findByText(`${weekdayLabel}, then every ${weekday} · To CST Mar Roukoz`),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(mockReplace).toHaveBeenLastCalledWith(`/trip/${TRIP_ID}`);
  });

  it('names the first date the server made, not the chosen day it skipped', async () => {
    const later = new Date(Date.parse(DEPARTURE) + 7 * 24 * 3600_000).toISOString();
    mockRespond = () =>
      Promise.resolve(ok({ series_id: SERIES_ID, trip_ids: [TRIP_ID], first_departure_at: later }));
    await renderIn(
      <>
        <PublishReviewRoute />
        <PublishDoneRoute />
      </>,
      filled({ repeat: true }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await screen.findByText('Your trip is published');
    const date = formatDate(new Date(later));
    expect(
      screen.getByText(`${date}, then every ${weekday} · To CST Mar Roukoz`),
    ).toBeOnTheScreen();
  });

  it('opens My trips with Done when a series has no trip yet', async () => {
    mockRespond = () =>
      Promise.resolve(ok({ series_id: SERIES_ID, trip_ids: [], first_departure_at: null }));
    await renderIn(
      <>
        <PublishReviewRoute />
        <PublishDoneRoute />
      </>,
      filled({ repeat: true }),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Publish' }));
    await screen.findByText('Your trip is published');
    // No date is made yet (holidays, or it starts later), so the line names none.
    expect(screen.getByText(`Every ${weekday} · To CST Mar Roukoz`)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Find passengers now' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(mockReplace).toHaveBeenLastCalledWith('/trips');
  });

  it('starts M16 again for the trip back, the time empty', async () => {
    await publishThenDone();
    await fireEvent.press(screen.getByRole('button', { name: 'Add the return trip' }));
    expect(mockReplace).toHaveBeenLastCalledWith('/publish');
    await act(() => Promise.resolve());
    expect(seen()).toEqual({
      ...filled(),
      direction: 'from_campus',
      leaveAt: null,
      arriveBy: null,
    });
  });
});

/**
 * publish_trip as the database runs it (idem_begin, 03 §1.4, and step 8): the same key and arguments replay, the
 * same key with others is idempotency_key_reused, another key at the same time is booking_conflict. The first
 * answer is lost on the way back, after the trip was made.
 */
function lossyServer() {
  let made: { key: string; hash: string } | null = null;
  mockRespond = ({ name, args }) => {
    if (name !== 'publish_trip') return Promise.resolve(ok([]));
    const { p_client_request_id: key, ...rest } = args as { p_client_request_id: string };
    const hash = JSON.stringify(rest);
    if (made === null) {
      made = { key, hash };
      return Promise.resolve({
        data: null,
        error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' },
        status: 0,
      });
    }
    if (made.key !== key) return Promise.resolve(raised('booking_conflict', 409));
    return Promise.resolve(made.hash === hash ? published : raised('idempotency_key_reused', 422));
  };
}
const quoteOf = (quoteId: string, ttlMs: number) => ({
  data: {
    quoteId,
    durationS: 22 * 60,
    expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    route: null,
  },
  error: null,
});
const button = (name: string) => screen.getByRole('button', { name });
/** Lets the 500 ms quote wait and its answer pass. */
const settleQuote = () => act(() => new Promise<void>((done) => setTimeout(done, 700)));

describe('M20: a publish whose answer was lost', () => {
  it('Publish again after the 10 min quote ran out finds the trip', async () => {
    lossyServer();
    mockKeys = [...KEYS];
    quoter
      .mockResolvedValueOnce(quoteOf(QUOTE_ID, 1_500))
      .mockResolvedValue(quoteOf(TRIP_ID, 600_000));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(button('Publish'));
    await screen.findByText('No connection. Check your network and try again.');
    await act(() => new Promise<void>((done) => setTimeout(done, 1_600)));
    await fireEvent.press(button('Publish'));
    await waitFor(() => expect(mockCalls).toHaveLength(2));
    await act(() => Promise.resolve());
    expect(screen.queryByText(/already sent with different details/)).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/publish/done');
  });

  it('sends a lost publish again with the cost share it was sent with, whatever is read since', async () => {
    lossyServer();
    mockKeys = [...KEYS];
    mockPricing = 'on';
    mockCars = { status: 'ready', cars: [] };
    let show: (page: ReactNode) => void = () => undefined;
    function Pages() {
      const [page, setPage] = useState<ReactNode>(<PublishReviewRoute key="first" />);
      useEffect(() => {
        show = setPage;
      }, []);
      return page;
    }
    await renderIn(<Pages />, filled());
    await fireEvent.press(button('Publish'));
    await screen.findByText('No connection. Check your network and try again.');
    mockPricing = 'loading';
    mockCars = { status: 'loading' };
    await act(() => show(<PublishReviewRoute key="second" />));
    await fireEvent.press(button('Publish'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/publish/done'));
    const [first, again] = mockCalls.filter(({ name }) => name === 'publish_trip');
    expect(again?.args).toEqual(first?.args);
    expect(first?.args).toMatchObject({ p_price_mode: 'free' });
  });

  it('Back, Next and Publish again with the same draft finds the trip', async () => {
    lossyServer();
    mockKeys = [...KEYS];
    let show: (page: ReactNode) => void = () => undefined;
    function Pages() {
      const [page, setPage] = useState<ReactNode>(<PublishReviewRoute key="first" />);
      useEffect(() => {
        show = setPage;
      }, []);
      return page;
    }
    await renderIn(<Pages />, filled());
    await fireEvent.press(button('Publish'));
    await screen.findByText('No connection. Check your network and try again.');
    await act(() => show(<PublishSeatsRoute />));
    await act(() => show(<PublishReviewRoute key="second" />));
    await fireEvent.press(button('Publish'));
    await waitFor(() => expect(mockCalls).toHaveLength(2));
    await act(() => Promise.resolve());
    expect(
      screen.queryByText('This clashes with another trip or ride at the same time.'),
    ).toBeNull();
    expect(mockReplace).toHaveBeenCalledWith('/publish/done');
  });
});

describe('M20: what is kept of an unanswered publish', () => {
  const sentArgs = () =>
    mockCalls
      .filter(({ name }) => name === 'publish_trip')
      .map(({ args }) => args as Record<string, unknown>);

  it('sends a weekly publish again with the same key and quote', async () => {
    const lost = {
      data: null,
      error: { message: 'TypeError: Network request failed', details: '', hint: '', code: '' },
      status: 0,
    };
    let calls = 0;
    mockRespond = () =>
      Promise.resolve(
        (calls += 1) === 1
          ? lost
          : ok({ series_id: SERIES_ID, trip_ids: [TRIP_ID], first_departure_at: DEPARTURE }),
      );
    quoter
      .mockResolvedValueOnce(quoteOf(QUOTE_ID, 1_500))
      .mockResolvedValue(quoteOf(TRIP_ID, 600_000));
    await renderIn(<PublishReviewRoute />, filled({ repeat: true }));
    await fireEvent.press(button('Publish'));
    await screen.findByText('No connection. Check your network and try again.');
    await act(() => new Promise<void>((done) => setTimeout(done, 1_600)));
    await fireEvent.press(button('Publish'));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/publish/done'));
    const [first, second] = sentArgs();
    expect(second).toEqual(first);
  });

  it('takes a new key once the form changed', async () => {
    lossyServer();
    mockKeys = [...KEYS];
    let back: () => void = () => undefined;
    function Pages() {
      const { dispatch } = usePublishDraft();
      const [page, setPage] = useState('first');
      useEffect(() => {
        back = () => {
          dispatch({ type: 'seats', seats: 2 });
          setPage('second');
        };
      }, [dispatch]);
      return <PublishReviewRoute key={page} />;
    }
    await renderIn(<Pages />, filled());
    await fireEvent.press(button('Publish'));
    await screen.findByText('No connection. Check your network and try again.');
    await act(() => back());
    await fireEvent.press(button('Publish'));
    await waitFor(() => expect(mockCalls).toHaveLength(2));
    const [first, second] = sentArgs();
    expect(second?.['p_client_request_id']).not.toBe(first?.['p_client_request_id']);
    expect(second?.['p_seats']).toBe(2);
  });
});

describe('M20: a campus closed while the trip was written', () => {
  it('says the campus is closed, reads the campuses again and stays up without it', async () => {
    mockRespond = () => Promise.resolve(raised('not_found', 404, { field: 'campus_id' }));
    await renderIn(<PublishReviewRoute />, filled());
    await fireEvent.press(button('Publish'));
    await waitFor(() => expect(mockCalls).toHaveLength(1));
    await act(() => Promise.resolve());
    expect(
      screen.getByText('This campus is closed for new trips. Choose another campus.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText("This trip isn't available.")).toBeNull();
    expect(mockRetryCampuses).toHaveBeenCalled();
  });
});

describe('M16: the point, the campus and the quote', () => {
  it('with no campus yet, the point row leads somewhere', async () => {
    await renderIn(<PublishRouteRoute />);
    const row = screen.getByRole('button', { name: /^Where (do you start|are you heading)\?/ });
    const state = row.props.accessibilityState as { disabled?: boolean } | undefined;
    if (state?.disabled === true) return; // off would be honest too
    await fireEvent.press(row);
    const led =
      mockPush.mock.calls.length > 0 ||
      screen.queryAllByRole('radio', { name: /^CST Mar Roukoz/ }).length > 0;
    expect(led).toBe(true);
  });

  it("starts with the member's last campus (05 M16 Shows, 5.B Offer a ride)", async () => {
    mockRespond = () =>
      Promise.resolve(ok([{ campus_id: mockCampus.id, last_chosen_at: '2026-12-01T08:00:00Z' }]));
    await renderIn(<PublishRouteRoute />);
    await waitFor(() => expect(mockCalls).toHaveLength(2));
    // The two reads of the page: the last campus, and the home point that fills the start in (S0-124b).
    expect((mockCalls as { name: string }[]).map((c) => c.name)).toEqual([
      'get_my_recent_campuses',
      'get_my_home_point',
    ]);
    await act(() => Promise.resolve());
    expect(seen()?.campusId).toBe(mockCampus.id);
  });

  it('prefers the campus of the link to the last one', async () => {
    const mockNear = { ...mockCampus, id: '1c6b4d2f-8e3a-4f9b-8d7c-2a3f4e5d6c7b', code: 'CXB' };
    mockCampuses = { status: 'ready', campuses: [mockCampus, mockNear] };
    mockParams = { campus: mockNear.id };
    mockRespond = () =>
      Promise.resolve(ok([{ campus_id: mockCampus.id, last_chosen_at: '2026-12-01T08:00:00Z' }]));
    await renderIn(<PublishRouteRoute />);
    await waitFor(() => expect(mockCalls).toHaveLength(2));
    // The two reads of the page: the last campus, and the home point that fills the start in (S0-124b).
    expect((mockCalls as { name: string }[]).map((c) => c.name)).toEqual([
      'get_my_recent_campuses',
      'get_my_home_point',
    ]);
    await act(() => Promise.resolve());
    expect(seen()?.campusId).toBe(mockNear.id);
  });

  it('asks the quote again from Try again after no connection', async () => {
    quoter.mockResolvedValueOnce({
      data: null,
      error: { code: 'network', params: {}, hint: null, status: 0 },
    });
    await renderIn(<PublishRouteRoute />, filled());
    await settleQuote();
    expect(button('Next')).toBeDisabled();
    await fireEvent.press(button('Try again'));
    await waitFor(() => expect(button('Next')).toBeEnabled());
    expect(quoter).toHaveBeenCalledTimes(2);
  });

  it.each(['rate_limited', 'edge_blocked'] as const)(
    'asks the quote again from Try again after %s (05 §4.4)',
    async (code) => {
      quoter.mockResolvedValueOnce({
        data: null,
        error: { code, params: {}, hint: null, status: 429 },
      });
      await renderIn(<PublishRouteRoute />, filled());
      await settleQuote();
      expect(button('Next')).toBeDisabled();
      await fireEvent.press(button('Try again'));
      await waitFor(() => expect(button('Next')).toBeEnabled());
    },
  );

  it.each([true, false])(
    'on iPhone says a failed quote only from the page in front (in front: %s)',
    async (inFront) => {
      mockFocused = inFront;
      jest.replaceProperty(Platform, 'OS', 'ios');
      const said = jest
        .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
        .mockImplementation(() => undefined);
      // The spy of the case before is the same one: its calls are not this case's.
      said.mockClear();
      quoter.mockResolvedValueOnce({
        data: null,
        error: { code: 'network', params: {}, hint: null, status: 0 },
      });
      await renderIn(<PublishRouteRoute />, filled());
      await settleQuote();
      expect(said.mock.calls.length > 0).toBe(inFront);
      jest.restoreAllMocks();
    },
  );

  it('keeps Next off for a point the chosen campus refuses (05 M16 Accept)', async () => {
    quoter.mockResolvedValue({
      data: null,
      error: { code: 'pin_out_of_area', params: { field: 'pin', rule: 'too_close' }, hint: null },
    });
    await renderIn(<PublishRouteRoute />, filled({ campusId: mockCampus.id }));
    await settleQuote();
    expect(quoter).toHaveBeenCalled();
    expect(button('Next')).toBeDisabled();
  });

  it('says why when the chosen campus refuses the point', async () => {
    quoter.mockResolvedValue({
      data: null,
      error: { code: 'pin_out_of_area', params: { field: 'pin', rule: 'too_close' }, hint: null },
    });
    await renderIn(<PublishRouteRoute />, filled({ campusId: mockCampus.id }));
    await settleQuote();
    expect(
      screen.getByText('This point is outside the area CoUSJ serves for now.'),
    ).toBeOnTheScreen();
  });

  it('keeps Next off for "by 07:40" after 07:30 while the drive is still being asked', async () => {
    quoter.mockImplementation(() => new Promise(() => undefined));
    await renderIn(<PublishRouteRoute />, filled({ leaveAt: '07:30', arriveBy: '07:40' }));
    await settleQuote();
    expect(button('Next')).toBeDisabled();
  });

  it('keeps a way to read the campuses again after its snackbar has gone', async () => {
    mockCampuses = {
      status: 'error',
      error: { code: 'network', params: {} },
      retrying: false,
    };
    jest.useFakeTimers();
    try {
      await renderIn(<PublishRouteRoute />);
      expect(button('Try again')).toBeOnTheScreen(); // control: offered at first
      await act(() => jest.advanceTimersByTimeAsync(10_100)); // its 10 s
      await act(() => jest.advanceTimersByTimeAsync(2_000)); // its fade
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull(); // control: gone by now
      // The campus row is the only thing left to press.
      await fireEvent.press(screen.getByRole('button', { name: /· campus$/ }));
      expect(
        mockRetryCampuses.mock.calls.length > 0 ||
          screen.queryByRole('button', { name: 'Try again' }) !== null,
      ).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('M16: Android Back with the campus list open', () => {
  it('closes the list and keeps the draft, and listens only while the list is open', async () => {
    const handlers: (() => boolean | null | undefined)[] = [];
    const add = jest
      .spyOn(BackHandler, 'addEventListener')
      .mockImplementation((_event, handler) => {
        const press = handler as () => boolean;
        handlers.push(press);
        return { remove: () => void handlers.splice(handlers.indexOf(press), 1) };
      });
    await renderIn(<PublishRouteRoute />, filled());
    expect(handlers).toHaveLength(0);
    await fireEvent.press(button('To CST Mar Roukoz. Change the campus'));
    expect(screen.getByTestId('publish-campus-scroll')).toBeOnTheScreen();
    let taken: boolean | null | undefined = false;
    await act(() => {
      taken = handlers.at(-1)?.();
    });
    expect(taken).toBe(true);
    expect(screen.queryByTestId('publish-campus-scroll')).toBeNull();
    expect(button('Next')).toBeOnTheScreen();
    expect(seen()?.campusId).toBe(mockCampus.id);
    expect(handlers).toHaveLength(0);
    add.mockRestore();
  });
});
