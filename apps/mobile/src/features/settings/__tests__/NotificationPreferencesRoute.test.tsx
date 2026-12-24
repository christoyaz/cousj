// M65's route (05 M65; B93; review-log X7-4): the five switches, saved one press at a time; a failed save puts the
// switch back and says so; a failed read shows the error state with a retry.
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { renderWithI18n } from '../../../test/render';
import { NotificationPreferencesRoute } from '../screens/NotificationPreferencesRoute';

jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}));

const mockRpc = jest.fn();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => mockRpc(name, args) as Promise<unknown>,
    }),
  }),
}));

const ALL_ON = {
  requests: true,
  trip_changes: true,
  reminders: true,
  messages: true,
  saved_rides: true,
};
const ok = (data: unknown) => Promise.resolve({ data, error: null, status: 200 });
const fail = () =>
  Promise.resolve({ data: null, error: { code: 'XX000', message: 'boom' }, status: 500 });

describe('NotificationPreferencesRoute (M65)', () => {
  beforeEach(() => mockRpc.mockReset());

  it('shows the five switches as the server has them, and the line about safety notices', async () => {
    mockRpc.mockImplementation(() => ok({ ...ALL_ON, saved_rides: false }));
    await renderWithI18n(<NotificationPreferencesRoute />);
    expect(await screen.findByRole('switch', { name: 'Requests and invites' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Trip changes and cancellations' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Reminders before a trip' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Messages' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Saved rides' })).not.toBeChecked();
    expect(screen.getByText('Safety and account notices always come through.')).toBeOnTheScreen();
  });

  it('saves a press and keeps what the server answered', async () => {
    mockRpc.mockImplementation((name: string) =>
      ok(name === 'set_notification_preferences' ? { ...ALL_ON, messages: false } : ALL_ON),
    );
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    expect(mockRpc).toHaveBeenCalledWith('set_notification_preferences', {
      p_requests: true,
      p_trip_changes: true,
      p_reminders: true,
      p_messages: false,
      p_saved_rides: true,
    });
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Messages' })).not.toBeChecked());
  });

  it('a failed save puts the switch back and says so', async () => {
    mockRpc.mockImplementation((name: string) =>
      name === 'set_notification_preferences' ? fail() : ok(ALL_ON),
    );
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    await screen.findByText("Couldn't save. Try again.");
    expect(screen.getByRole('switch', { name: 'Messages' })).toBeChecked();
  });

  it('a failed read offers a retry that reads again', async () => {
    mockRpc.mockImplementationOnce(fail).mockImplementation(() => ok(ALL_ON));
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('switch', { name: 'Messages' })).toBeChecked();
  });
});
