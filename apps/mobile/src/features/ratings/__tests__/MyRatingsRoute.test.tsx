// M49, Ratings & reliability (05 M49 as amended by S0-131; B76): the average once there are enough ratings, the tags
// with their counts and the three reliability counts. Queried by role, name and text (09 §4.10).
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
import { renderWithI18n } from '../../../test/render';
import { MyRatingsRoute } from '../screens/MyRatingsRoute';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useFocusEffect: () => undefined,
  useRouter: () => ({
    back: mockBack,
    push: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
  }),
}));

const mockDrawn: string[] = [];
jest.mock('../../../ui/AppIcon', () => ({
  AppIcon: ({ name }: { name: string }) => {
    mockDrawn.push(name);
    return null;
  },
}));

const mockRpc = jest.fn<unknown, [string]>();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => Promise.resolve(mockRpc(name)) }),
  }),
}));

const ok = (data: unknown) => ({ data, error: null, status: 200 });
const summary = (over: object = {}) => ({
  average: 4.5,
  count: 3,
  min_for_average: 3,
  tags: { punctual: 2, friendly: 1 },
  reliability: { late_cancellations: 1, no_shows: 0, late_arrivals: 2 },
  ...over,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockDrawn.length = 0;
});
afterEach(() => resetConnection());

it('shows the average, the count, the tags and the reliability counts', async () => {
  mockRpc.mockReturnValue(ok(summary()));
  await renderWithI18n(<MyRatingsRoute />);
  await waitFor(() =>
    expect(screen.getByLabelText('Average 4.5 out of 5, 3 ratings')).toBeOnTheScreen(),
  );
  expect(mockRpc).toHaveBeenCalledWith('get_my_rating_summary');
  expect(screen.getByLabelText('Punctual, 2')).toBeOnTheScreen();
  expect(screen.getByLabelText('Friendly, 1')).toBeOnTheScreen();
  expect(screen.queryByLabelText(/Safe driving/u)).toBeNull();
  expect(screen.getByLabelText('Late cancellations, 1')).toBeOnTheScreen();
  expect(screen.getByLabelText('No-shows, 0')).toBeOnTheScreen();
  expect(screen.getByLabelText('Late arrivals, 2')).toBeOnTheScreen();
});

it('before the third rating says when the average appears, and no tag section with no tag', async () => {
  mockRpc.mockReturnValue(ok(summary({ average: null, count: 2, tags: {} })));
  await renderWithI18n(<MyRatingsRoute />);
  await waitFor(() =>
    expect(screen.getByText('Your average appears after 3 ratings (2 so far).')).toBeOnTheScreen(),
  );
  expect(screen.queryByText('What went well')).toBeNull();
});

// An average is published in groups of three (08 §13.5), so a minimum of 4 or 5 is first reached at 6.
it('names the first count at which the average really appears', async () => {
  mockRpc.mockReturnValue(ok(summary({ average: null, count: 4, min_for_average: 4, tags: {} })));
  await renderWithI18n(<MyRatingsRoute />);
  await waitFor(() =>
    expect(screen.getByText('Your average appears after 6 ratings (4 so far).')).toBeOnTheScreen(),
  );
});

it('a failed read offers Try again, which reads again', async () => {
  mockRpc.mockReturnValueOnce({ data: null, error: { message: 'x', code: 'P0001' }, status: 500 });
  mockRpc.mockReturnValue(ok(summary()));
  await renderWithI18n(<MyRatingsRoute />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
  await waitFor(() => expect(screen.getByLabelText('No-shows, 0')).toBeOnTheScreen());
});

it('says ratings are not available while the extra is off', async () => {
  mockRpc.mockReturnValue(ok(null));
  await renderWithI18n(<MyRatingsRoute />);
  await waitFor(() => expect(screen.getByText('Ratings are not available.')).toBeOnTheScreen());
});

it('fills the stars to the rounded average', async () => {
  mockRpc.mockReturnValue(ok(summary({ average: 3.4 })));
  await renderWithI18n(<MyRatingsRoute />);
  await screen.findByLabelText('Average 3.4 out of 5, 3 ratings');
  const stars = mockDrawn.filter((name) => name.startsWith('rating.')).slice(-5);
  expect(stars).toEqual(['rating.on', 'rating.on', 'rating.on', 'rating.off', 'rating.off']);
});

it('says when the figures shown are from before the phone went offline', async () => {
  mockRpc.mockReturnValue(ok(summary()));
  await renderWithI18n(<MyRatingsRoute />);
  await screen.findByLabelText('No-shows, 0');
  await act(() => setConnection({ offline: true }));
  expect(screen.getByText(/You're offline/u)).toBeOnTheScreen();
});

it('Back goes back', async () => {
  mockRpc.mockReturnValue(ok(summary()));
  await renderWithI18n(<MyRatingsRoute />);
  await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
  expect(mockBack).toHaveBeenCalled();
});
