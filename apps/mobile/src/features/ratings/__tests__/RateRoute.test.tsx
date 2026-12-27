// M48 (05 M48 as amended by S0-131; B75): stars and positive tags for the other member of a completed ride, sent once
// with submit_rating; after one or two stars the app offers a private report. Queried by role and name (09 §4.10).
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { RateRoute } from '../screens/RateRoute';

const BOOKING = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const DRIVER = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

const mockBack = jest.fn();
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({
    back: mockBack,
    push: mockPush,
    replace: mockReplace,
    canGoBack: () => true,
  }),
  useLocalSearchParams: () => ({ bookingId: '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c' }),
}));

let mockKeys = 0;
jest.mock('expo-crypto', () => ({
  ...jest.requireActual<object>('expo-crypto'),
  randomUUID: () => `key-${String((mockKeys += 1))}`,
}));

const mockRpc = jest.fn<unknown, [string, unknown?]>();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => Promise.resolve(mockRpc(name, args)),
    }),
  }),
}));

const ok = (data: unknown) => ({ data, error: null, status: 200 });
const pending = (role: 'driver' | 'passenger') => ({
  booking_id: BOOKING,
  trip_id: '7a1d0c3e-5b2f-4c1a-9e8d-1f2a3b4c5d6e',
  ratee_role: role,
  other: { user_id: DRIVER, first_name: 'Karim', last_name: 'Haddad', verified: true },
  direction: 'to_campus',
  campus_code: 'CST',
  departure_at: '2026-12-21T05:30:00+00:00',
});

function answer(role: 'driver' | 'passenger', offerReport = false) {
  mockRpc.mockImplementation((name: string) =>
    name === 'list_pending_ratings'
      ? ok([
          {
            ...pending(role),
            booking_id: '2c3d4e5f-6a7b-4c8d-9e0f-1a2b3c4d5e6f',
            other: { user_id: DRIVER, first_name: 'Rita', last_name: 'Nassar', verified: true },
          },
          pending(role),
        ])
      : ok({ revealed: false, offer_report: offerReport }),
  );
}
const sent = () => mockRpc.mock.calls.filter(([name]) => name === 'submit_rating');

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

// iOS has no live regions: the words are announced (07 §9.2).
function spyOnIosAnnouncements() {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
  announce.mockClear();
  return () => announce.mock.calls.map(([text]) => text);
}

describe('M48 Rate', () => {
  it('asks about the other member by full name and offers the four driver tags', async () => {
    answer('driver');
    await renderWithI18n(<RateRoute />);
    await screen.findByRole('header', { name: 'How was your ride with Karim Haddad?' });
    for (const name of ['Punctual', 'Safe driving', 'Friendly', 'Clean car']) {
      expect(screen.getByRole('checkbox', { name })).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Done' })).toBeDisabled();
  });

  it('offers a passenger’s two tags only', async () => {
    answer('passenger');
    await renderWithI18n(<RateRoute />);
    await screen.findByRole('checkbox', { name: 'Punctual' });
    expect(screen.queryByRole('checkbox', { name: 'Clean car' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Safe driving' })).toBeNull();
  });

  it('sends the stars and the tags once, then says it stays hidden', async () => {
    answer('driver');
    await renderWithI18n(<RateRoute />);
    await fireEvent.press(await screen.findByRole('radio', { name: '4 stars' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Friendly' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await screen.findByText(
      'Your rating stays hidden until Karim Haddad rates you too. If they do not within 7 days of the ride, it is never shown.',
    );
    expect(sent()).toHaveLength(1);
    expect(sent()[0]?.[1]).toMatchObject({
      p_booking_id: BOOKING,
      p_stars: 4,
      p_tags: ['friendly'],
    });
  });

  it('after two stars offers a private report about that member', async () => {
    answer('driver', true);
    await renderWithI18n(<RateRoute />);
    await fireEvent.press(await screen.findByRole('radio', { name: '2 stars' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Tell a moderator' }));
    expect(mockReplace).toHaveBeenCalledWith(`/report/new?subject=user&id=${DRIVER}&from=rating`);
  });

  it('skips without sending', async () => {
    answer('driver');
    await renderWithI18n(<RateRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Skip' }));
    expect(mockBack).toHaveBeenCalled();
    expect(sent()).toHaveLength(0);
  });

  it('says so when the ride can no longer be rated', async () => {
    mockRpc.mockImplementation(() => ok([]));
    await renderWithI18n(<RateRoute />);
    await screen.findByText('This ride can no longer be rated.');
  });

  it('announces on iOS that the ride can no longer be rated', async () => {
    const said = spyOnIosAnnouncements();
    mockRpc.mockImplementation(() => ok([]));
    await renderWithI18n(<RateRoute />);
    await screen.findByText('This ride can no longer be rated.');
    expect(said()).toEqual(['This ride can no longer be rated.']);
  });

  it('announces on iOS the report offer after a low rating', async () => {
    const said = spyOnIosAnnouncements();
    answer('driver', true);
    await renderWithI18n(<RateRoute />);
    await fireEvent.press(await screen.findByRole('radio', { name: '2 stars' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await screen.findByRole('button', { name: 'Tell a moderator' });
    expect(said()).toEqual([
      'Your rating stays hidden until Karim Haddad rates you too. If they do not within 7 days of the ride, it is never shown.',
      'Want to tell a moderator privately?',
    ]);
  });

  it('keeps the form and says why when the server refuses', async () => {
    mockRpc.mockImplementation((name: string) =>
      name === 'list_pending_ratings'
        ? ok([pending('driver')])
        : {
            data: null,
            error: { code: 'PT409', message: 'too_late', details: '{}', hint: null },
            status: 409,
          },
    );
    await renderWithI18n(<RateRoute />);
    await fireEvent.press(await screen.findByRole('radio', { name: '5 stars' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.getByTestId('rate.refusal')).toBeTruthy());
    expect(screen.getByRole('radio', { name: '5 stars' })).toBeChecked();
    // A retry of the same stars and tags sends the same key (03 §4.5).
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(sent()).toHaveLength(2));
    const keys = sent().map(([, args]) => (args as Record<string, unknown>)['p_client_request_id']);
    expect(keys[0]).toEqual(expect.any(String));
    expect(keys[1]).toBe(keys[0]);
  });

  it('takes "already rated" as done, and still offers the report after two stars', async () => {
    mockRpc.mockImplementation((name: string) =>
      name === 'list_pending_ratings'
        ? ok([pending('driver')])
        : {
            data: null,
            error: { code: 'PT409', message: 'duplicate_request', details: '{}', hint: null },
            status: 409,
          },
    );
    await renderWithI18n(<RateRoute />);
    await fireEvent.press(await screen.findByRole('radio', { name: '2 stars' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    await screen.findByText('You already rated this ride.');
    expect(screen.getByRole('button', { name: 'Tell a moderator' })).toBeTruthy();
  });
});
