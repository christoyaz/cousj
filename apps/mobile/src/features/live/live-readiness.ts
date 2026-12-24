// B38a client part 1b (04 §5.3): what the driver's app checks before `start_live_session`. Foreground use only
// (08 L-2): no background permission is asked, here or anywhere.
import * as Location from 'expo-location';
import { PermissionsAndroid, Platform } from 'react-native';

export type LiveReadiness = 'ready' | 'services_off' | 'permission_denied' | 'precise_required';

/**
 * 04 §5.3's checks before `start_live_session`: services on, the foreground permission granted and precise; on
 * Android 13+ POST_NOTIFICATIONS is asked too (a refusal only hides the notice). The explainer sheet is the caller's.
 */
export async function checkLiveReadiness(): Promise<LiveReadiness> {
  if (!(await Location.hasServicesEnabledAsync())) return 'services_off';
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return 'permission_denied';
  if (permission.android?.accuracy === 'coarse' || permission.ios?.accuracy === 'reduced') {
    return 'precise_required';
  }
  if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(
      () => undefined,
    );
  }
  return 'ready';
}

/**
 * True while the phone will still ask the driver for the location permission (not given yet, and not refused for
 * good): the app then shows the live-location notice first (05 §10.4, 08 `live.disclosure`: "right before the OS
 * location prompt while the permission is not yet granted on the device", Play's prominent disclosure). A phone that
 * cannot say counts as not due: `checkLiveReadiness` is the one that asks.
 */
export async function locationPromptDue(): Promise<boolean> {
  try {
    const permission = await Location.getForegroundPermissionsAsync();
    // An approximate grant on Android is asked again for the precise one (checkLiveReadiness): the notice comes first.
    if (permission.granted) return permission.android?.accuracy === 'coarse';
    return permission.canAskAgain;
  } catch {
    return false;
  }
}
