// M64's route: reads the phone's states (the OS notification permission, Android's location permission), the
// saved navigation app, and re-reads them when the app comes back from the phone's settings. It writes only the
// app's name (nav-preference), and goes to the legal route and About.
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { SettingsRoute } from '../screens/SettingsRoute';
import type { PhonePorts } from '../phone-ports';

jest.mock('../../../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '1', commit: null, environment: null }),
}));
jest.mock('../../../lib/push-native', () => ({ expoPushPort: () => ({}) }));

// X7's per-type switches: the row shows only while features.notification_preferences is on.
const mockFlag = jest.fn();
jest.mock('../../../lib/supabase', () => ({
  getSupabase: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, key: string) => ({
          abortSignal: () => ({ maybeSingle: () => mockFlag(key) as Promise<unknown> }),
        }),
      }),
    }),
  }),
}));
const flag = (value: boolean) => ({ data: { value }, error: null, status: 200 });
const lost = { data: null, error: { code: '', message: 'network' }, status: 0 };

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
  beforeEach(() => mockFlag.mockReset().mockResolvedValue(flag(false)));
  afterEach(() => jest.restoreAllMocks());

  const row = () => screen.queryByRole('button', { name: 'Notification types' });
  /** The app's state listeners, to bring it back to the front by hand. */
  function resumable(): () => Promise<void> {
    const listeners: ((state: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
      listeners.push(handler);
      return { remove: jest.fn() };
    });
    return () =>
      act(async () => {
        listeners.forEach((listener) => listener('active'));
        await Promise.resolve();
      });
  }

  it('hides the notification types while their flag is off', async () => {
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await screen.findByRole('button', { name: 'Location, On' });
    expect(mockFlag).toHaveBeenCalledWith('features.notification_preferences');
    expect(row()).toBeNull();
  });

  it('shows the notification types while the flag is on, and opens M65', async () => {
    mockFlag.mockResolvedValue(flag(true));
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Notification types' }));
    expect(mockPush).toHaveBeenCalledWith('/settings/notifications');
  });

  it('follows the flag when the app comes back, and keeps the row through a lost read', async () => {
    const resume = resumable();
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    await screen.findByRole('button', { name: 'Location, On' });
    mockFlag.mockResolvedValue(flag(true));
    await resume();
    expect(row()).toBeOnTheScreen();
    mockFlag.mockResolvedValue(lost);
    await resume();
    expect(row()).toBeOnTheScreen();
    mockFlag.mockResolvedValue(flag(false));
    await resume();
    expect(row()).toBeNull();
  });

  it('tries a lost first read again by itself', async () => {
    jest.useFakeTimers();
    mockFlag.mockResolvedValueOnce(lost).mockResolvedValue(flag(true));
    await renderWithI18n(<SettingsRoute ports={ports()} />);
    expect(row()).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(4_000);
    });
    expect(row()).toBeOnTheScreen();
    jest.useRealTimers();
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
    await fireEvent.press(
      screen.getByRole('button', { name: 'About, Version 1.0.0 · licences · map credits' }),
    );
    expect(mockPush).toHaveBeenLastCalledWith('/settings/about');
    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  });
});
