// M64's route: reads the phone's states (the OS notification permission, Android's location permission), the
// saved navigation app, and re-reads them when the app comes back from the phone's settings. It writes only the
// app's name (nav-preference), and goes to the legal route and About.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { SettingsRoute } from '../screens/SettingsRoute';
import type { PhonePorts } from '../phone-ports';

jest.mock('../../../lib/push-native', () => ({ expoPushPort: () => ({}) }));

// X7's per-type switches: the row shows only when the server answers them (its flag is on).
const mockRpc = jest.fn();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    rpc: (name: string) => ({ abortSignal: () => mockRpc(name) as Promise<unknown> }),
  }),
}));

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  ...jest.requireActual<Record<string, unknown>>('expo-router'),
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true, replace: jest.fn() }),
}));

function ports(over: Partial<PhonePorts> = {}): PhonePorts {
  return {
    android: true,
    notifications: jest.fn().mockResolvedValue('denied'),
    location: jest.fn().mockResolvedValue(true),
    openSettings: jest.fn(),
    getNavApp: jest.fn().mockResolvedValue(null),
    setNavApp: jest.fn().mockResolvedValue(undefined),
    ...over,
  };
}

describe('SettingsRoute (M64)', () => {
  beforeEach(() =>
    mockRpc.mockResolvedValue({
      data: null,
      error: { code: 'PT400', message: 'invalid_input' },
      status: 400,
    }),
  );
  afterEach(() => jest.restoreAllMocks());

  it('hides the notification types while the server refuses them (flag off)', async () => {
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await screen.findByRole('button', { name: 'Location, On' });
    expect(screen.queryByRole('button', { name: 'Notification types' })).toBeNull();
  });

  it('shows the notification types once the server answers them, and opens M65', async () => {
    mockRpc.mockResolvedValue({
      data: {
        requests: true,
        trip_changes: true,
        reminders: true,
        messages: true,
        saved_rides: true,
      },
      error: null,
      status: 200,
    });
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Notification types' }));
    expect(mockPush).toHaveBeenCalledWith('/settings/notifications');
  });

  it('reads the types again when the app comes back, and keeps a row already shown', async () => {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listeners.push(handler);
      return { remove: jest.fn() };
    });
    const resume = () =>
      act(async () => {
        listeners.forEach((listener) => listener('active'));
        await Promise.resolve();
      });
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await screen.findByRole('button', { name: 'Location, On' });
    expect(screen.queryByRole('button', { name: 'Notification types' })).toBeNull();
    mockRpc.mockResolvedValue({
      data: {
        requests: true,
        trip_changes: true,
        reminders: true,
        messages: true,
        saved_rides: true,
      },
      error: null,
      status: 200,
    });
    await resume();
    expect(screen.getByRole('button', { name: 'Notification types' })).toBeOnTheScreen();
    mockRpc.mockResolvedValue({ data: null, error: { message: 'offline' }, status: 0 });
    await resume();
    expect(screen.getByRole('button', { name: 'Notification types' })).toBeOnTheScreen();
  });

  it('reads the phone states and opens the phone settings from a row', async () => {
    const p = ports();
    await renderWithI18n(<SettingsRoute ports={p} />);
    await screen.findByRole('button', { name: 'Notifications, Off. Open settings to change it' });
    expect(screen.getByRole('button', { name: 'Location, On' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Location, On' }));
    expect(p.openSettings).toHaveBeenCalledTimes(1);
  });

  it('reads iOS location as "See your phone settings": the app has no read that never prompts', async () => {
    const p = ports({ android: false, location: jest.fn().mockResolvedValue(null) });
    await renderWithI18n(<SettingsRoute ports={p} />);
    await screen.findByRole('button', { name: 'Location, See your phone settings' });
  });

  it('a failing read leaves "See your phone settings", never a crash', async () => {
    const p = ports({ notifications: jest.fn().mockRejectedValue(new Error('no')) });
    await renderWithI18n(<SettingsRoute ports={p} />);
    await screen.findByRole('button', { name: 'Notifications, See your phone settings' });
  });

  it('shows the saved navigation app and saves a new choice, by name only', async () => {
    const p = ports({ getNavApp: jest.fn().mockResolvedValue('waze') });
    await renderWithI18n(<SettingsRoute ports={p} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Navigation app, Waze' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Google Maps' }));
    expect(p.setNavApp).toHaveBeenCalledWith('google_maps');
    await screen.findByRole('button', { name: 'Navigation app, Google Maps' });
  });

  it('keeps the old choice and says nothing new when the save fails', async () => {
    const p = ports({
      getNavApp: jest.fn().mockResolvedValue('waze'),
      setNavApp: jest.fn().mockRejectedValue(new Error('storage')),
    });
    await renderWithI18n(<SettingsRoute ports={p} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Navigation app, Waze' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Ask each time' }));
    await waitFor(() => expect(p.setNavApp).toHaveBeenCalledWith(null));
    expect(await screen.findByRole('button', { name: 'Navigation app, Waze' })).toBeOnTheScreen();
  });

  it('reads the states again when the app becomes active (back from the phone settings)', async () => {
    let onChange: ((state: string) => void) | null = null;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      onChange = listener as (state: string) => void;
      return { remove: jest.fn() };
    });
    const notifications = jest.fn().mockResolvedValueOnce('denied').mockResolvedValue('granted');
    await renderWithI18n(<SettingsRoute ports={ports({ notifications })} />);
    await screen.findByRole('button', { name: 'Notifications, Off. Open settings to change it' });
    await act(() => {
      onChange?.('active');
    });
    await screen.findByRole('button', { name: 'Notifications, On' });
    expect(notifications).toHaveBeenCalledTimes(2);
  });

  it('opens the privacy notice (M66) and About, and goes back', async () => {
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Privacy notice' }));
    expect(mockPush).toHaveBeenLastCalledWith('/legal/privacy_notice');
    await fireEvent.press(screen.getByRole('button', { name: 'About' }));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/about');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
