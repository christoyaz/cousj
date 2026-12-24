// The platform ports (review round 1, B14b): a later open only reads the answer and never prompts. On iOS
// MapLibre has no read that never prompts, so `check` answers false and never reaches its request.
import { PermissionsAndroid, Platform } from 'react-native';
import {
  MAP_LOCATION_ASKED_KEY,
  platformLocationPorts,
  POSITION_TIMEOUT_MS,
} from '../map-location-ports';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
const mockRequestPermissions = jest.fn(() => Promise.resolve(true));
const mockCurrentPosition = jest.fn<Promise<unknown>, []>();
jest.mock('@maplibre/maplibre-react-native', () => ({
  LocationManager: {
    requestPermissions: () => mockRequestPermissions(),
    getCurrentPosition: () => mockCurrentPosition(),
  },
}));

const mockServicesEnabled = jest.fn<Promise<boolean>, []>();
const mockEnableProvider = jest.fn<Promise<void>, []>();
const mockRealFix = jest.fn<Promise<unknown>, [unknown]>(() => Promise.reject(new Error('off')));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getCurrentPositionAsync: (options: unknown) => mockRealFix(options),
  hasServicesEnabledAsync: () => mockServicesEnabled(),
  enableNetworkProviderAsync: () => mockEnableProvider(),
}));

describe('platformLocationPorts', () => {
  afterEach(() => jest.restoreAllMocks());

  it('on iOS, check never calls the request that prompts', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    await expect(platformLocationPorts.check()).resolves.toBe(false);
    expect(mockRequestPermissions).not.toHaveBeenCalled();
  });

  it('on Android, check reads fine or coarse without asking', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const check = jest
      .spyOn(PermissionsAndroid, 'check')
      .mockImplementation((p) =>
        Promise.resolve(p === PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION),
      );
    const request = jest.spyOn(PermissionsAndroid, 'requestMultiple');
    await expect(platformLocationPorts.check()).resolves.toBe(true);
    expect(check).toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('on Android, request asks for both and takes either', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const { ACCESS_FINE_LOCATION: FINE, ACCESS_COARSE_LOCATION: COARSE } =
      PermissionsAndroid.PERMISSIONS;
    const { GRANTED, DENIED } = PermissionsAndroid.RESULTS;
    const ask = jest
      .spyOn(PermissionsAndroid, 'requestMultiple')
      .mockResolvedValue({ [FINE]: DENIED, [COARSE]: GRANTED } as never);
    await expect(platformLocationPorts.request()).resolves.toBe(true);
    expect(ask).toHaveBeenCalledWith([FINE, COARSE]);
  });

  it('keeps whether it asked on the phone, under its own key', async () => {
    await expect(platformLocationPorts.wasAsked()).resolves.toBe(false);
    await platformLocationPorts.markAsked();
    await expect(platformLocationPorts.wasAsked()).resolves.toBe(true);
    expect(MAP_LOCATION_ASKED_KEY).toBe('map_location_asked');
  });

  describe('enableServices', () => {
    beforeEach(() => {
      mockEnableProvider.mockReset().mockResolvedValue();
      mockServicesEnabled.mockReset().mockResolvedValue(false);
    });

    it('on Android with services off, shows the system prompt and says they are on', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      await expect(platformLocationPorts.enableServices?.()).resolves.toBe(true);
      expect(mockEnableProvider).toHaveBeenCalled();
    });

    it('says no when the member refuses the prompt', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      mockEnableProvider.mockRejectedValue(new Error('denied'));
      await expect(platformLocationPorts.enableServices?.()).resolves.toBe(false);
    });

    it('shows no prompt when services are on (no fix in time)', async () => {
      jest.replaceProperty(Platform, 'OS', 'android');
      mockServicesEnabled.mockResolvedValue(true);
      await expect(platformLocationPorts.enableServices?.()).resolves.toBe(false);
      expect(mockEnableProvider).not.toHaveBeenCalled();
    });

    it('does nothing on iOS, which has no such prompt', async () => {
      jest.replaceProperty(Platform, 'OS', 'ios');
      await expect(platformLocationPorts.enableServices?.()).resolves.toBe(false);
      expect(mockEnableProvider).not.toHaveBeenCalled();
    });
  });

  describe('position', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('gives the fix with its accuracy, and leaves no timer behind', async () => {
      mockCurrentPosition.mockResolvedValue({
        coords: { latitude: 33.9, longitude: 35.5, accuracy: 18 },
      });
      await expect(platformLocationPorts.position()).resolves.toEqual({
        lat: 33.9,
        lng: 35.5,
        accuracyM: 18,
      });
      expect(jest.getTimerCount()).toBe(0);
    });

    // MapLibre only reads the phone's last fix, which is empty just after location is turned on (05 §10.1).
    it('asks for a real fix when the phone has no last one, without a system dialog', async () => {
      mockCurrentPosition.mockResolvedValue(undefined);
      mockRealFix.mockResolvedValueOnce({
        coords: { latitude: 34.1, longitude: 35.6, accuracy: 30 },
      });
      await expect(platformLocationPorts.position()).resolves.toEqual({
        lat: 34.1,
        lng: 35.6,
        accuracyM: 30,
      });
      expect(mockRealFix).toHaveBeenCalledWith({ accuracy: 3, mayShowUserSettingsDialog: false });
    });

    it('gives null when MapLibre has none, and when none comes within 10 s', async () => {
      mockCurrentPosition.mockResolvedValue(undefined);
      await expect(platformLocationPorts.position()).resolves.toBeNull();
      mockCurrentPosition.mockReturnValue(new Promise(() => undefined));
      const slow = platformLocationPorts.position();
      jest.advanceTimersByTime(POSITION_TIMEOUT_MS);
      await expect(slow).resolves.toBeNull();
    });
  });
});
