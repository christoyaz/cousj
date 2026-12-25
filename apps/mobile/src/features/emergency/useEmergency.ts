// The features.urgence flag and the numbers (05 M50). The last answer is kept on this phone (two settings, no
// personal data), so the screen opens in airplane mode. Off until something says on: no copy and no answer
// means off.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getEmergencySettings } from '@cousj/api-client';
import { parseSavedEmergency, type EmergencyNumber, type EmergencySettings } from '@cousj/schemas';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { DEFAULT_NUMBERS } from './numbers';

export const EMERGENCY_KEY = 'emergency';
export const EMERGENCY_TIMEOUT_MS = 10_000;

export interface Emergency {
  status: 'loading' | 'on' | 'off';
  numbers: readonly EmergencyNumber[];
}

async function savedCopy(): Promise<EmergencySettings | null> {
  try {
    const text = await AsyncStorage.getItem(EMERGENCY_KEY);
    return text === null ? null : parseSavedEmergency(JSON.parse(text));
  } catch {
    return null;
  }
}

const view = (settings: EmergencySettings | null): Emergency => ({
  status: settings?.enabled === true ? 'on' : 'off',
  numbers: settings?.numbers ?? DEFAULT_NUMBERS,
});

/**
 * The read's answer, or null once the signal aborts: the abort does not reach every wait (a token refresh with
 * no network).
 */
export function endedBy<T>(signal: AbortSignal, read: () => Promise<T>): Promise<T | null> {
  return Promise.race([
    (async () => read())(),
    new Promise<null>((resolve) => signal.addEventListener('abort', () => resolve(null))),
  ]);
}

export function useEmergency(): Emergency {
  const [state, setState] = useState<Emergency>({ status: 'loading', numbers: DEFAULT_NUMBERS });
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMERGENCY_TIMEOUT_MS);
    void (async () => {
      const saved = await savedCopy();
      // A saved "on" shows at once; a saved "off" waits for the server's answer.
      if (live && saved?.enabled === true) setState(view(saved));
      // No network, or no client: the saved copy stands.
      const fresh = await endedBy(controller.signal, () =>
        getEmergencySettings(getSupabase(), controller.signal),
      ).catch(() => null);
      clearTimeout(timer);
      if (fresh !== null) {
        AsyncStorage.setItem(EMERGENCY_KEY, JSON.stringify(fresh)).catch(() => undefined);
      }
      if (live) setState(view(fresh ?? saved));
    })();
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  return state;
}
