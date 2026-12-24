// M65's route (05 M65; B93; review-log X7-4): the five switches, saved one press at a time; a failed save puts the
// switch back and says so; a failed read shows the error state with a retry.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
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

  it('saves a press and keeps what the server answered', async () => {
    // Another phone turned Reminders off meanwhile: the screen shows the server's answer, not the press.
    mockRpc.mockImplementation((name: string) =>
      ok(
        name === 'set_notification_preferences'
          ? { ...ALL_ON, messages: false, reminders: false }
          : ALL_ON,
      ),
    );
    await renderWithI18n(<NotificationPreferencesRoute />);
    await fireEvent.press(await screen.findByRole('switch', { name: 'Messages' }));
    expect(saves()[0]).toEqual({
      p_requests: true,
      p_trip_changes: true,
      p_reminders: true,
      p_messages: false,
      p_saved_rides: true,
    });
    await waitFor(() => expect(toggle('Reminders before a trip')).not.toBeChecked());
    expect(toggle('Messages')).not.toBeChecked();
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
