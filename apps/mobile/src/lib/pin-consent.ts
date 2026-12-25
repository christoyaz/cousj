// The caller's `location_pin` consent (05 §10.1; 08 §6). A withdrawal stays until the member gives the consent again
// in the app, so the OS permission alone never lets the app read the position. What was last read or done is kept in
// memory for the screens still mounted (Home behind the privacy page).
import { listMyConsents, type ReadError } from '@cousj/api-client';
import { useSyncExternalStore } from 'react';
import { getSupabase } from './supabase';

/** `allowed`: given, or never answered. `unknown`: the read failed, and nothing may be read on it. */
export type PinConsent = 'allowed' | 'withdrawn' | 'unknown';

const READ_TIMEOUT_MS = 10_000;

let withdrawn = false;
// Orders what is learned: a read's answer counts only if nothing newer (a later read, or an action here) has.
let clock = 0;
let applied = 0;
const listeners = new Set<() => void>();

function remember(state: 'allowed' | 'withdrawn', ticket: number): void {
  applied = ticket;
  withdrawn = state === 'withdrawn';
  listeners.forEach((listener) => listener());
}

export type PinConsentRead =
  { state: 'allowed' | 'withdrawn' } | { state: 'unknown'; error: ReadError };

/** What the app learned: a read's answer, or a withdrawal or grant made here. */
export function notePinConsent(state: 'allowed' | 'withdrawn'): void {
  remember(state, ++clock);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** What is remembered right now, for code that runs after an await. */
export const isPinWithdrawn = (): boolean => withdrawn;

export function usePinWithdrawn(): boolean {
  return useSyncExternalStore(subscribe, () => withdrawn);
}

export async function readPinConsent(): Promise<PinConsent> {
  return (await readPinConsentResult()).state;
}

/** The same read, with why it failed when it did. An answer that is out of date gives what is remembered. */
export async function readPinConsentResult(): Promise<PinConsentRead> {
  const ticket = ++clock;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
  try {
    const result = await listMyConsents(getSupabase(), abort.signal);
    if (result.error !== null) return { state: 'unknown', error: result.error };
    if (ticket < applied) return { state: withdrawn ? 'withdrawn' : 'allowed' };
    const pins = result.data.find((c) => c.purpose === 'location_pin');
    const state = pins?.state === 'withdrawn' ? 'withdrawn' : 'allowed';
    remember(state, ticket);
    return { state };
  } catch {
    return { state: 'unknown', error: { code: 'unknown', params: {}, hint: null } };
  } finally {
    clearTimeout(timer);
  }
}
