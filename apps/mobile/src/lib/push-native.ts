// The phone's side of push (B25; 05 §10.2; ADR 0012): the PushPort over expo-notifications and expo-device,
// the EAS project id the build was made for, and the app's one registrar, shared by the shell's registration
// at each boot and sign-out's step 1, so sign-out unregisters the token boot registered.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AppState, Platform } from 'react-native';
import { getBuildInfo } from './buildInfo';
import {
  createPushRegistrar,
  type PushPermission,
  type PushPort,
  type PushRegistrar,
  type PushTap,
  type PushTapPort,
} from './push';
import { getSupabase } from './supabase';

/** Expo's push API, the library's own default, named so that it never registers the device itself (ADR 0012). */
const EXPO_API = 'https://exp.host/--/api/v2/';

function toPermission(answer: { status: string; canAskAgain: boolean }): PushPermission {
  const status =
    answer.status === 'granted' || answer.status === 'denied' ? answer.status : 'undetermined';
  return { status, canAskAgain: answer.canAskAgain };
}

/** The device token's text, or null for a shape that has none (the web's). */
function deviceText(token: { data: unknown }): string | null {
  return typeof token.data === 'string' ? token.data : null;
}

export function expoPushPort(): PushPort {
  // iOS sends the token event for each of the app's own token fetches too (expo-notifications'
  // PushTokenModule.didRegister), which would start another fetch and registration, and so on (critical
  // review round 1 of part 3, finding 2). An event while a fetch runs, or with the device token already
  // seen, is not a new token. Memory only, like the Expo token.
  let lastDevice: string | null = null;
  let fetching = 0;
  return {
    async setChannel({ id, name, importance }) {
      await Notifications.setNotificationChannelAsync(id, {
        name,
        importance:
          importance === 'high'
            ? Notifications.AndroidImportance.HIGH
            : Notifications.AndroidImportance.DEFAULT,
      });
    },
    async getPermission() {
      return toPermission(await Notifications.getPermissionsAsync());
    },
    async requestPermission() {
      // CoUSJ shows no badge count, so iOS is not asked for one.
      return toPermission(
        await Notifications.requestPermissionsAsync({
          ios: { allowAlert: true, allowSound: true, allowBadge: false },
        }),
      );
    },
    async getToken(projectId) {
      // A simulator gets no push token (05 §10.2 step 5): Expo is not asked.
      if (!Device.isDevice) throw new Error('no push token on a simulator');
      fetching += 1;
      try {
        // The device token first, handed to Expo, so the library does not fetch it a second time.
        const devicePushToken = await Notifications.getDevicePushTokenAsync();
        lastDevice = deviceText(devicePushToken);
        // Naming Expo's server keeps the library's own registration off: without it the library posts the
        // device token to Expo at every launch, before the boot gate (part 3 review round 2, finding 1).
        const { data } = await Notifications.getExpoPushTokenAsync({
          projectId,
          devicePushToken,
          baseUrl: EXPO_API,
        });
        return data;
      } finally {
        fetching -= 1;
      }
    },
    onTokenChange(listener) {
      // The listener is handed the phone's own FCM or APNs token, which the server refuses: it is not passed
      // on; the registrar fetches Expo's token afresh.
      const subscription = Notifications.addPushTokenListener((token) => {
        const text = deviceText(token);
        const own = fetching > 0 || (text !== null && text === lastDevice);
        lastDevice = text;
        if (!own) listener();
      });
      return {
        remove: () => {
          subscription.remove();
        },
      };
    },
  };
}

/**
 * What a push does while the app runs (05 §11 Handler). With no handler expo-notifications drops one that comes
 * while the app is open; with this one it is only listed then, with no banner and no sound.
 */
function handlePushes(): void {
  Notifications.setNotificationHandler({
    handleNotification: () => {
      const away = AppState.currentState !== 'active';
      return Promise.resolve({
        shouldShowBanner: away,
        shouldShowList: true,
        shouldPlaySound: away,
        shouldSetBadge: true,
      });
    },
  });
}

/** 05 §12.3: a tap that waited for the sign-in longer than this is dropped. */
const TAP_EXPIRY_MS = 10 * 60_000;

/** A response that is a tap on the push itself (not an action button or a dismissal), as a PushTap. */
function tapOf(response: unknown): PushTap | null {
  if (typeof response !== 'object' || response === null) return null;
  const { actionIdentifier, notification } = response as {
    actionIdentifier?: unknown;
    notification?: { request?: { identifier?: unknown; content?: { data?: unknown } } } | null;
  };
  if (actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  const identifier = notification?.request?.identifier;
  if (typeof identifier !== 'string') return null;
  return { key: identifier, data: notification?.request?.content?.data ?? null };
}

/**
 * The taps on delivered pushes (05 §11 Tap; B25): the push's data is read by the shell, never logged. One
 * delivery is handed over once for the port's life (the app's run): the library keeps its last response, warm
 * taps included, so a tap the listener opened would otherwise come back as the "launch" tap of a later sign-in
 * (lane review, 15 Dec 2026). Each tap handed over is also cleared from the library. A tap older than 10 minutes
 * is not handed over (05 §12.3), counted from when this run first got it, so the port listens from the start,
 * signed out too; the push's own delivery time says nothing about when it was tapped.
 */
export function expoTapPort(): PushTapPort {
  const handed = new Set<string>();
  const firstGot = new Map<string, number>();
  const got = (tap: PushTap): number => {
    const at = firstGot.get(tap.key) ?? Date.now();
    firstGot.set(tap.key, at);
    return at;
  };
  const note = (response: unknown) => {
    const tap = tapOf(response);
    if (tap !== null) got(tap);
  };
  try {
    Notifications.addNotificationResponseReceivedListener(note);
    note(Notifications.getLastNotificationResponse());
  } catch {
    // No library to listen to: takeLaunchTap answers null.
  }
  const hand = (tap: PushTap | null): PushTap | null => {
    if (tap === null) return null;
    const at = got(tap);
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // The library's own store; nothing else to do.
    }
    if (handed.has(tap.key) || Date.now() - at > TAP_EXPIRY_MS) return null;
    handed.add(tap.key);
    return tap;
  };
  return {
    onTap(listener) {
      const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
        const tap = hand(tapOf(response));
        if (tap !== null) listener(tap);
      });
      return {
        remove: () => {
          subscription.remove();
        },
      };
    },
    takeLaunchTap() {
      try {
        return Promise.resolve(hand(tapOf(Notifications.getLastNotificationResponse())));
      } catch {
        return Promise.resolve(null);
      }
    },
  };
}

let sharedTaps: PushTapPort | null = null;
/** The app's tap port, made on first use. */
export function appPushTaps(): PushTapPort {
  if (sharedTaps === null) {
    handlePushes();
    sharedTaps = expoTapPort();
  }
  return sharedTaps;
}

/** The EAS project of the build (app.config.ts `extra.eas.projectId`), or null where it has none. */
export function readProjectId(): string | null {
  const extra: Record<string, unknown> = Constants.expoConfig?.extra ?? {};
  const eas = extra['eas'];
  if (typeof eas !== 'object' || eas === null) return null;
  const projectId: unknown = (eas as Record<string, unknown>)['projectId'];
  return typeof projectId === 'string' && projectId !== '' ? projectId : null;
}

let shared: PushRegistrar | null = null;

/** The app's registrar, made on first use; one for the whole run, across sign-ins. */
export function appPushRegistrar(): PushRegistrar {
  shared ??= createPushRegistrar({
    port: expoPushPort(),
    client: getSupabase(),
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    appVersion: getBuildInfo().version,
    projectId: readProjectId(),
  });
  return shared;
}

/**
 * Sign-out's step 1 (05 §6.1): best effort under 3 s; never throws, never holds sign-out up. It makes the
 * registrar if the shell never did (a cold start that signs out from M09 or the charter), which then fetches
 * this install's token to unregister it (critical review round 1 of part 3, finding 3).
 */
export async function unregisterPush(): Promise<void> {
  try {
    await appPushRegistrar().unregister();
  } catch {
    // Best effort: sign-out goes on.
  }
}
