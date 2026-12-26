// M65's route (05 M65; B93; review-log X7-4): the five switches, saved one press at a time; a failed save puts the
// switch back and says so; a failed read shows the error state with a retry.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { resetConnection, setConnection } from '../../../lib/connection';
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
      abortSignal: (signal: AbortSignal) => mockRpc(name, args, signal) as Promise<unknown>,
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
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
    resetConnection();
  });

  const toggle = (name: string) => screen.getByRole('switch', { name });
  /** The arguments of each save sent. */
  const saves = (): unknown[] =>
    (mockRpc.mock.calls as unknown[][])
      .filter(([name]) => name === 'set_notification_preferences')
      .map(([, args]) => args);

  it('shows the five switches as the server has them, and the line about safety notices', async () => {
    mockRpc.mockImplementation(() => ok({ ...ALL_ON, saved_rides: false }));
    await renderWithI18n(<NotificationPreferencesRoute />);
    expect(await screen.findByRole('switch', { name: 'Requests and invites' })).toBeChecked();
    expect(toggle('Trip changes and cancellations')).toBeChecked();
    expect(toggle('Reminders before a trip')).toBeChecked();
    expect(toggle('Messages')).toBeChecked();
    expect(toggle('Saved rides')).not.toBeChecked();
    expect(screen.getByText('Safety and account notices always come through.')).toBeOnTheScreen();
  });

  /** The function's own rule: a null argument keeps the switch as it is. */
  const server = (stored: typeof ALL_ON) => (name: string, args?: unknown) => {
    if (name === 'set_notification_preferences') {
      for (const [arg, value] of Object.entries(args as Record<string, boolean | null>)) {
        if (value !== null) stored[arg.slice(2) as keyof typeof ALL_ON] = value;
      }
    }
    return ok({ ...stored });
  };

  it('saves only the switch pressed, so a change from another phone stays', async () => {
    const stored = { ...ALL_ON };
    mockRpc.mockImplementation(server(stored));
    await renderWithI18n(<NotificationPreferencesRoute />);
    await screen.findByRole('switch', { name: 'Messages' });
    // Another phone turns Reminders off while this page is open.
    stored.reminders = false;
    await fireEvent.press(toggle('Messages'));
    expect(saves()[0]).toEqual({
      p_requests: null,
      p_trip_changes: null,
      p_reminders: null,
      p_messages: false,
      p_saved_rides: null,
    });
    await waitFor(() => expect(toggle('Reminders before a trip')).not.toBeChecked());
    expect(toggle('Messages')).not.toBeChecked();
    expect(stored.reminders).toBe(false);
  });

  it('gives up after 10 seconds on a call that never settles', async () => {
    jest.useFakeTimers();
    let reads = 0;
    mockRpc.mockImplementation((name: string) => {
      if (name === 'set_notification_preferences') return new Promise(() => undefined);
      reads += 1;
      return reads === 1 ? ok(ALL_ON) : fail();
    });
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
    expect(toggle('Messages')).toBeEnabled();
    expect(screen.getByText("Couldn't save. Try again.")).toBeOnTheScreen();
  });

  it('offline, says so and takes no press (05 S-OFF)', async () => {
    mockRpc.mockImplementation(() => ok(ALL_ON));
    await renderWithI18n(<NotificationPreferencesRoute />);
    await screen.findByRole('switch', { name: 'Messages' });
    await act(() => setConnection({ offline: true }));
    expect(toggle('Messages')).toBeDisabled();
    // The banner, and the reason by the switches.
    expect(screen.getAllByText(/You're offline\./)).toHaveLength(2);
    await fireEvent.press(toggle('Messages'));
    expect(saves()).toHaveLength(0);
    await act(() => setConnection({ offline: false }));
    expect(toggle('Messages')).toBeEnabled();
  });

  it('moves the switch at once and takes no second press while the save runs', async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockRpc.mockImplementation((name: string) =>
      name === 'set_notification_preferences'
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : ok(ALL_ON),
    );
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    expect(toggle('Messages')).not.toBeChecked();
    expect(toggle('Saved rides')).toBeDisabled();
    await fireEvent.press(toggle('Saved rides'));
    expect(saves()).toHaveLength(1);
    await act(async () => {
      answer({ data: { ...ALL_ON, messages: false }, error: null, status: 200 });
      await Promise.resolve();
    });
    expect(toggle('Saved rides')).toBeEnabled();
  });

  it('a failed save puts the switch back and says so, aloud too', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    mockRpc.mockImplementation((name: string) =>
      name === 'set_notification_preferences' ? fail() : ok(ALL_ON),
    );
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    await screen.findByText("Couldn't save. Try again.");
    expect(toggle('Messages')).toBeChecked();
    expect(announce).toHaveBeenCalledWith("Couldn't save. Try again.");
  });

  it('reads again after a lost answer: a save the server did apply shows as saved', async () => {
    let stored = ALL_ON;
    mockRpc.mockImplementation((name: string) => {
      if (name !== 'set_notification_preferences') return ok(stored);
      stored = { ...ALL_ON, messages: false };
      return fail();
    });
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    await waitFor(() => expect(toggle('Saved rides')).toBeEnabled());
    expect(toggle('Messages')).not.toBeChecked();
    expect(screen.queryByText("Couldn't save. Try again.")).toBeNull();
  });

  it('gives up on a save after 10 seconds, and falls back when the read fails too', async () => {
    jest.useFakeTimers();
    let reads = 0;
    mockRpc.mockImplementation((name: string, _args: unknown, signal: AbortSignal) => {
      if (name === 'set_notification_preferences') {
        return new Promise((resolve) => {
          signal.addEventListener('abort', () =>
            resolve({ data: null, error: { message: 'AbortError' }, status: 0 }),
          );
        });
      }
      reads += 1;
      return reads === 1 ? ok(ALL_ON) : fail();
    });
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    await act(async () => {
      await jest.advanceTimersByTimeAsync(10_000);
    });
    expect(toggle('Messages')).toBeChecked();
    expect(screen.getByText("Couldn't save. Try again.")).toBeOnTheScreen();
  });

  it('a failed read offers a retry that reads again', async () => {
    mockRpc.mockImplementationOnce(fail).mockImplementation(() => ok(ALL_ON));
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('switch', { name: 'Messages' })).toBeChecked();
  });
});
