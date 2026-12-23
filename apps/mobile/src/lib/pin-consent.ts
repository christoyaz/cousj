// The caller's `location_pin` consent (05 §10.1; 08 §6). A withdrawal stays until the member gives the consent again
// in the app, so the OS permission alone never lets the app read the position. What was last read or done is kept in
// memory for the screens still mounted (Home behind the privacy page).
import { listMyConsents } from '@cousj/api-client';
import { useSyncExternalStore } from 'react';
import { getSupabase } from './supabase';

/** `allowed`: given, or never answered. `unknown`: the read failed, and nothing may be read on it. */
export type PinConsent = 'allowed' | 'withdrawn' | 'unknown';

const READ_TIMEOUT_MS = 10_000;

let withdrawn = false;
const listeners = new Set<() => void>();

/** Called when the consent was read, withdrawn or given again. */
export function notePinConsent(state: 'allowed' | 'withdrawn'): void {
  withdrawn = state === 'withdrawn';
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function usePinWithdrawn(): boolean {
  return useSyncExternalStore(subscribe, () => withdrawn);
}

export async function readPinConsent(): Promise<PinConsent> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
  try {
    const result = await listMyConsents(getSupabase(), abort.signal);
    if (result.error !== null) return 'unknown';
    const pins = result.data.find((consent) => consent.purpose === 'location_pin');
    const state = pins?.state === 'withdrawn' ? 'withdrawn' : 'allowed';
    notePinConsent(state);
    return state;
  } catch {
    return 'unknown';
  } finally {
    clearTimeout(timer);
  }
}
