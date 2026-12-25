// The platform side of map-location.ts. Android asks for fine and coarse location together and takes either
// one (a member may allow the approximate position only), and reads the answer later with no prompt. iOS asks
// "while using the app" through MapLibre, which has no status read that never prompts: its request prompts
// whenever iOS is undecided, which it is again after "Allow Once" or when the app was closed mid-ask (review
// round 1). So on iOS a later open answers "refused" without asking; the pin picker's "Use my location" asks
// just in time (05 §10.1, B27). Whether the app asked is kept on the phone (AsyncStorage), never sent.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LocationManager } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import { PermissionsAndroid, Platform } from 'react-native';
import type { MapLocationPorts, PositionFix } from './map-location';

export const MAP_LOCATION_ASKED_KEY = 'map_location_asked';
/** 05 §10.1: one fix, given up after 10 s. */
export const POSITION_TIMEOUT_MS = 10_000;

/** One foreground fix: the phone's last one through MapLibre, else a real one (05 §10.1); we keep nothing of it. */
async function readPosition(): Promise<PositionFix | null> {
  const fix =
    (await LocationManager.getCurrentPosition()) ??
    // With location off this rejects: that is "no fix", so enableServices gets its turn.
    (await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
      mayShowUserSettingsDialog: false, // the one prompt is enableServices', after this read
    }).catch(() => null));
  if (fix === null) return null;
  const { latitude, longitude, accuracy } = fix.coords;
  return {
    lat: latitude,
    lng: longitude,
    accuracyM: typeof accuracy === 'number' && Number.isFinite(accuracy) ? accuracy : null,
  };
}

const { ACCESS_FINE_LOCATION: FINE, ACCESS_COARSE_LOCATION: COARSE } =
  PermissionsAndroid.PERMISSIONS;
const { GRANTED } = PermissionsAndroid.RESULTS;

export const platformLocationPorts: MapLocationPorts = {
  wasAsked: async () => (await AsyncStorage.getItem(MAP_LOCATION_ASKED_KEY)) === '1',
  markAsked: () => AsyncStorage.setItem(MAP_LOCATION_ASKED_KEY, '1'),
  request: async () => {
    if (Platform.OS === 'android') {
      const answer = await PermissionsAndroid.requestMultiple([FINE, COARSE]);
      return answer[FINE] === GRANTED || answer[COARSE] === GRANTED;
    }
    return LocationManager.requestPermissions();
  },
  check: async () => {
    if (Platform.OS === 'android') {
      return (await PermissionsAndroid.check(FINE)) || (await PermissionsAndroid.check(COARSE));
    }
    return false;
  },
  position: async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        readPosition(),
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), POSITION_TIMEOUT_MS);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  },
  // Android has a system prompt that turns location services on; iOS has none (the screen offers Open settings).
  enableServices: async () => {
    if (Platform.OS !== 'android' || (await Location.hasServicesEnabledAsync())) return false;
    try {
      await Location.enableNetworkProviderAsync();
      return true;
    } catch {
      return false; // refused
    }
  },
};
