// What Home may know of the position (04 §4.5 rule 2; 08 L-2): the permission is only READ, never asked; the last
// known fix is read only once it was given; any failure is "no". The phone's module is a fake.
import * as Location from 'expo-location';
import { readPinConsent } from '../../../lib/pin-consent';
import { readHomePosition } from '../home-position';

jest.mock('expo-location', () => ({
  getForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  requestForegroundPermissionsAsync: jest.fn(),
}));
jest.mock('../../../lib/pin-consent', () => ({ readPinConsent: jest.fn() }));
const consent = jest.mocked(readPinConsent);
const permission = jest.mocked(Location.getForegroundPermissionsAsync);
const last = jest.mocked(Location.getLastKnownPositionAsync);

beforeEach(() => {
  jest.clearAllMocks();
  consent.mockResolvedValue('allowed');
});

describe('readHomePosition', () => {
  it.each(['withdrawn', 'unknown'] as const)(
    'reads nothing of the phone when the consent is %s, permission or not',
    async (state) => {
      consent.mockResolvedValue(state);
      permission.mockResolvedValue({ granted: true } as Location.LocationPermissionResponse);
      expect(await readHomePosition()).toEqual({ granted: false, last: null });
      expect(permission).not.toHaveBeenCalled();
      expect(last).not.toHaveBeenCalled();
    },
  );

  it('reads nothing of the position without the permission, and never asks for it', async () => {
    permission.mockResolvedValue({ granted: false } as Location.LocationPermissionResponse);
    expect(await readHomePosition()).toEqual({ granted: false, last: null });
    expect(last).not.toHaveBeenCalled();
    expect(Location.requestForegroundPermissionsAsync).not.toHaveBeenCalled();
  });

  it('gives the permission and the last known fix', async () => {
    permission.mockResolvedValue({ granted: true } as Location.LocationPermissionResponse);
    last.mockResolvedValue({
      coords: { latitude: 33.88, longitude: 35.5 },
    } as Location.LocationObject);
    expect(await readHomePosition()).toEqual({ granted: true, last: { lat: 33.88, lng: 35.5 } });
  });

  it('is granted with no fix when the phone has none, and "no" when the module fails', async () => {
    permission.mockResolvedValue({ granted: true } as Location.LocationPermissionResponse);
    last.mockResolvedValue(null);
    expect(await readHomePosition()).toEqual({ granted: true, last: null });
    permission.mockRejectedValue(new Error('no module'));
    expect(await readHomePosition()).toEqual({ granted: false, last: null });
  });
});
