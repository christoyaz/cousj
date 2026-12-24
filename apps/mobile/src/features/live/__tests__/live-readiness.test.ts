// B38a client part 1b (04 §5.3): the checks before `start_live_session`, with expo-location mocked.
import * as Location from 'expo-location';
import { PermissionsAndroid, Platform } from 'react-native';
import { checkLiveReadiness, locationPromptDue } from '../live-readiness';

jest.mock('expo-location', () => ({
  hasServicesEnabledAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
  getForegroundPermissionsAsync: jest.fn(),
}));
const loc = Location as jest.Mocked<typeof Location>;

describe('checkLiveReadiness (04 §5.3, before start_live_session)', () => {
  const granted = (extra: object = {}) => ({ granted: true, status: 'granted', ...extra });
  let version: jest.SpyInstance<string | number>;
  let askNotifications: jest.SpyInstance;
  beforeEach(() => {
    version = jest.spyOn(Platform, 'Version', 'get');
    loc.hasServicesEnabledAsync.mockResolvedValue(true);
    loc.requestForegroundPermissionsAsync.mockResolvedValue(
      granted({ android: { accuracy: 'fine' } }) as never,
    );
    jest.replaceProperty(Platform, 'OS', 'android');
    version.mockReturnValue(34);
    askNotifications = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue('granted');
  });
  afterEach(() => jest.restoreAllMocks());

  it('says services_off when location services are off, without asking for anything', async () => {
    loc.hasServicesEnabledAsync.mockResolvedValue(false);
    await expect(checkLiveReadiness()).resolves.toBe('services_off');
    expect(loc.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });
  it('says permission_denied when the driver refuses', async () => {
    loc.requestForegroundPermissionsAsync.mockResolvedValue({
      granted: false,
      status: 'denied',
    } as never);
    await expect(checkLiveReadiness()).resolves.toBe('permission_denied');
  });
  it('says precise_required for an approximate grant on Android and on iOS', async () => {
    loc.requestForegroundPermissionsAsync.mockResolvedValue(
      granted({ android: { accuracy: 'coarse' } }) as never,
    );
    await expect(checkLiveReadiness()).resolves.toBe('precise_required');
    jest.replaceProperty(Platform, 'OS', 'ios');
    loc.requestForegroundPermissionsAsync.mockResolvedValue(
      granted({ ios: { scope: 'whenInUse', accuracy: 'reduced' } }) as never,
    );
    await expect(checkLiveReadiness()).resolves.toBe('precise_required');
  });
  it('asks for POST_NOTIFICATIONS on Android 13 and later, and a refusal does not block', async () => {
    version.mockReturnValue(33); // Android 13 itself asks too
    askNotifications.mockRejectedValue(new Error('notification_prompt_failed'));
    await expect(checkLiveReadiness()).resolves.toBe('ready'); // a precise grant, services on
    expect(askNotifications).toHaveBeenCalledWith('android.permission.POST_NOTIFICATIONS');
  });
  it('does not ask for POST_NOTIFICATIONS before Android 13, nor on iOS', async () => {
    version.mockReturnValue(32);
    await checkLiveReadiness();
    version.mockReturnValue(34); // a new iOS "version" number must not matter
    jest.replaceProperty(Platform, 'OS', 'ios');
    loc.requestForegroundPermissionsAsync.mockResolvedValue(
      granted({ ios: { scope: 'whenInUse', accuracy: 'full' } }) as never,
    );
    await checkLiveReadiness();
    expect(askNotifications).not.toHaveBeenCalled();
  });
});

describe('locationPromptDue (05 §10.4, 08 live.disclosure: before the phone asks)', () => {
  afterEach(() => jest.restoreAllMocks());
  it.each([
    ['not asked yet', { granted: false, status: 'undetermined', canAskAgain: true }, true],
    [
      'refused but the phone will ask again',
      { granted: false, status: 'denied', canAskAgain: true },
      true,
    ],
    ['already granted', { granted: true, status: 'granted', canAskAgain: true }, false],
    [
      'refused for good: the phone will not ask',
      { granted: false, status: 'denied', canAskAgain: false },
      false,
    ],
  ])('%s', async (_name, permission, due) => {
    loc.getForegroundPermissionsAsync.mockResolvedValue(permission as never);
    await expect(locationPromptDue()).resolves.toBe(due);
  });
  it('is due again for an approximate grant on Android: the phone asks for the precise one', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    loc.getForegroundPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      canAskAgain: true,
      android: { accuracy: 'coarse' },
    } as never);
    await expect(locationPromptDue()).resolves.toBe(true);
  });
  it('is not due for a precise grant', async () => {
    loc.getForegroundPermissionsAsync.mockResolvedValue({
      granted: true,
      status: 'granted',
      canAskAgain: true,
      android: { accuracy: 'fine' },
    } as never);
    await expect(locationPromptDue()).resolves.toBe(false);
  });
  it('is not due when the phone cannot say', async () => {
    loc.getForegroundPermissionsAsync.mockRejectedValue(new Error('no'));
    await expect(locationPromptDue()).resolves.toBe(false);
  });
});
