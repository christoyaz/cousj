// The member's home point (02 S0-124b; 05 M44, M22, M16): read and saved for Edit profile, and offered to "Where
// to?" and Offer a ride as their pickup or start. The place's name is never "Home": a label goes to the server and
// to other members, so the offered point is named as M17 names any point (trip-quote's `pin` mode, the area's
// label). The point is personal data: memory only, never logged.
import { getMyHomePoint, quotePin, setMyHomePoint } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PinPurpose } from '../../lib/pin-result';
import { getSupabase } from '../../lib/supabase';

/** The limit of one call (05 §7.4's `timeout`). */
const LIMIT_MS = 10_000;

export interface LatLngPoint {
  lat: number;
  lng: number;
}

/** A call under the limit; null for any failure, a throw or a call that never settles included. */
async function ask<T>(
  call: (signal: AbortSignal) => Promise<{ data: T | null; error: unknown }>,
): Promise<T | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, LIMIT_MS);
  });
  try {
    const answer = call(controller.signal).then((r) => (r.error === null ? r.data : null));
    return await Promise.race([answer, late]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export type MyHomePoint =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; home: LatLngPoint | null };

export interface MyHomePointQuery {
  query: MyHomePoint;
  busy: boolean;
  /** Saves the point, or removes it (null). False when the server did not take it: nothing changes. */
  save: (point: LatLngPoint | null) => Promise<boolean>;
}

export function useMyHomePoint(): MyHomePointQuery {
  const [query, setQuery] = useState<MyHomePoint>({ status: 'loading' });
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  useEffect(() => {
    let stale = false;
    void ask((signal) => getMyHomePoint(getSupabase(), signal)).then((answer) => {
      if (!stale) {
        setQuery(answer === null ? { status: 'error' } : { status: 'ready', home: answer.home });
      }
    });
    return () => {
      stale = true;
    };
  }, []);
  const save = useCallback(async (point: LatLngPoint | null) => {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    const answer = await ask((signal) => setMyHomePoint(getSupabase(), point, signal));
    saving.current = false;
    setBusy(false);
    if (answer === null) return false;
    setQuery({ status: 'ready', home: answer.home });
    return true;
  }, []);
  return { query, busy, save };
}

export type HomePlace =
  | { status: 'loading' }
  /** No home point, or it cannot be offered: the screen fills its point as it did before. */
  | { status: 'none' }
  | { status: 'ready'; place: { label: string; lat: number; lng: number } };

/**
 * The home point as a place for `purpose` at the chosen campus; `loading` until a campus is chosen. Towards campus
 * only: it fills the pickup or the start (the notice's words, 05 M44), never the far end of a ride from campus.
 */
export function useHomePlace(
  campusId: string | null,
  direction: 'to_campus' | 'from_campus',
  purpose: Exclude<PinPurpose, 'home'>,
): HomePlace {
  const { query } = useMyHomePoint();
  const home = query.status === 'ready' ? query.home : null;
  const key = campusId === null ? null : `${campusId}|${purpose}`;
  const [held, setHeld] = useState<{ key: string; place: HomePlace } | null>(null);
  useEffect(() => {
    if (home === null || campusId === null || key === null || direction === 'from_campus') return;
    let stale = false;
    void ask((signal) =>
      quotePin(getSupabase(), { campusId, direction, purpose, point: home }, signal),
    ).then((quote) => {
      if (stale) return;
      const at = quote?.snapped ?? home;
      setHeld({
        key,
        place:
          quote === null
            ? { status: 'none' }
            : { status: 'ready', place: { label: quote.label, lat: at.lat, lng: at.lng } },
      });
    });
    return () => {
      stale = true;
    };
  }, [home, campusId, direction, purpose, key]);
  if (query.status === 'loading') return { status: 'loading' };
  if (home === null || direction === 'from_campus') return { status: 'none' };
  return held !== null && held.key === key ? held.place : { status: 'loading' };
}
