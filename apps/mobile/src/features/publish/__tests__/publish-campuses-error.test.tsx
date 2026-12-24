// M16 when the campus list cannot be read (05 §4.1 S-ERR): the snackbar goes after 10 s, so the campus page
// itself holds Try again and Get help. Fictitious data.
import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { PublishDraftProvider } from '../PublishDraftProvider';
import { PublishRouteRoute } from '../screens/PublishRouteRoute';

const mockError = { status: 'error', error: { code: 'network', params: {} }, retrying: false };
const mockRetry = jest.fn();
const mockPush = jest.fn();
jest.mock('../../campuses', () => ({
  useActiveCampuses: () => ({ query: mockError, retry: mockRetry }),
  useCampusPoints: () => ({ status: 'loading' }),
}));
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: () => ({ abortSignal: () => Promise.resolve({ data: [], error: null, status: 200 }) }),
    functions: { invoke: () => new Promise(() => undefined) },
  }),
}));
jest.mock('expo-router', () => ({
  ...jest.requireActual<object>('expo-router'),
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
}));

describe('M16 when the campus list cannot be read', () => {
  afterEach(() => jest.useRealTimers());

  it('still offers Try again when the driver opens the campus list after the snackbar has gone', async () => {
    jest.useFakeTimers();
    await renderWithI18n(
      <PublishDraftProvider>
        <PublishRouteRoute />
      </PublishDraftProvider>,
    );
    // Control: at first the failure is shown, with Try again.
    expect(screen.getByRole('button', { name: 'Try again' })).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(11_000));
    await act(() => jest.advanceTimersByTime(1_000));
    await fireEvent.press(screen.getByRole('button', { name: /campus/i }));
    // The campus page is open, and says the read failed.
    expect(screen.getByTestId('publish-campus-error')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockRetry).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Get help' }));
    expect(mockPush).toHaveBeenCalledWith('/help');
  });
});
