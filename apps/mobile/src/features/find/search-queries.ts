// The search's reads as hooks (B30; 05 §2: a screen calls hooks, the hooks call the api-client; 05 M22, M23).
// useSearchTrips reads search_trips once for each search the screen asks, under 05 §4.4's 10 s (a call that
// hears nothing for 10 s is `timeout`): the rows are a snapshot, read again only by retry() (05 §10: manual
// refresh only) or when the screen asks a search again. Each read is numbered, so another search's rows or error,
// or this search's older answer, are never shown under the current one; a read left behind (another search, the
// screen gone) is aborted and its answer dropped. The rows stay in the server's order, never re-sorted (05 M23).
// useRecentCampuses reads get_my_recent_campuses once per mount, for M22's first rows. useRecentPickup reads
// get_my_recent_pins once per mount, for M22's pre-filled point (05 M22 Accept); like M17's Recent list it is an
// optional tool, so a failed, malformed or empty read is silent.
import {
  getMyRecentCampuses,
  getSearchTimeWindow,
  getMyRecentPins,
  searchTrips,
  type SearchTripsResult,
  type RecentCampus,
  type RpcResult,
  type SearchTrip,
  type SearchTripsQuery,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { perfMark, perfNow, perfTakeSubmitted } from '../../lib/perf';
import { getSupabase } from '../../lib/supabase';
import type { FindPlace } from './form';

export const SEARCH_READ_TIMEOUT_MS = 10_000;

export type SearchTripsState =
  | { status: 'loading' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | { status: 'ready'; trips: readonly SearchTrip[]; estimated?: true };

export type RecentCampusesQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError; retrying: boolean }
  | { status: 'ready'; campuses: readonly RecentCampus[] };

// A call that rejected (a client set to throw): nothing it said is kept.
const FAILED = {
  status: 'error',
  error: { code: 'unknown', params: {} },
  retrying: false,
} as const;

/**
 * Starts one read under the time limit and gives the effect's clean-up: it aborts the read, and its query
 * reaches `settle` only while the read is current.
 */
function startRead<Q>(read: (signal: AbortSignal) => Promise<Q>, settle: (query: Q) => void) {
  let live = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_READ_TIMEOUT_MS);
  void read(controller.signal)
    .then((query) => {
      if (live) settle(query);
    })
    .finally(() => clearTimeout(timer));
  return () => {
    live = false;
    clearTimeout(timer);
    controller.abort();
  };
}

/** A shown error, now retrying; any other state as it is. */
function retrying<Q extends { status: string }>(query: Q): Q {
  return query.status === 'error' ? { ...query, retrying: true } : query;
}

function tripsState(result: SearchTripsResult): SearchTripsState {
  return result.error === null
    ? { status: 'ready', trips: result.data, ...(result.estimated && { estimated: true }) }
    : { status: 'error', error: result.error, retrying: false };
}

function campusesQuery(result: RpcResult<readonly RecentCampus[]>): RecentCampusesQuery {
  return result.error === null
    ? { status: 'ready', campuses: result.data }
    : { status: 'error', error: result.error, retrying: false };
}

/** One search's identity: the same values give the same key, whatever object holds them. */
function searchKey(search: SearchTripsQuery): string {
  return JSON.stringify([
    search.direction,
    search.campusId,
    search.pin.lat,
    search.pin.lng,
    search.localDate,
    search.localTime,
  ]);
}

/** The search a key names: the effect reads it from the key alone, so a new object never reads again. */
function fromKey(key: string): SearchTripsQuery {
  const [direction, campusId, lat, lng, localDate, localTime] = JSON.parse(key) as [
    SearchTripsQuery['direction'],
    string,
    number,
    number,
    string,
    string,
  ];
  return { direction, campusId, pin: { lat, lng }, localDate, localTime };
}

/** The ranked trips of one search (05 M23), and a way to read them again. */
export function useSearchTrips(search: SearchTripsQuery): {
  query: SearchTripsState;
  retry: () => void;
} {
  const key = searchKey(search);
  // Each search the screen asks is one read, numbered: going back to an earlier search is a new read, so its
  // old answer is never shown while it runs (the review of Wed 9 Dec 2026). The number moves during render,
  // React's pattern for state that follows a prop.
  const [asked, setAsked] = useState({ key, read: 0 });
  if (asked.key !== key) setAsked({ key, read: asked.read + 1 });
  const read = asked.key === key ? asked.read : asked.read + 1;
  const [state, setState] = useState<{ read: number; query: SearchTripsState } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // 05 §16's "search submit → results rendered": from the send (or the read's start, for a read nobody sent) to the
  // render that shows its rows.
  const started = useRef<{ read: number; at: number } | null>(null);
  useEffect(() => {
    const query = fromKey(key);
    started.current = { read, at: perfTakeSubmitted() ?? perfNow() };
    return startRead(
      (signal) =>
        searchTrips(getSupabase(), query, signal).then(tripsState, (): SearchTripsState => FAILED),
      (answer) => setState({ read, query: answer }),
    );
  }, [key, read, attempt]);
  const retry = useCallback(() => {
    setState((last) => (last === null ? null : { ...last, query: retrying(last.query) }));
    setAttempt((count) => count + 1);
  }, []);
  const shown = state?.read === read && state.query.status === 'ready';
  useEffect(() => {
    if (!shown || started.current?.read !== read) return;
    perfMark('search_results', perfNow() - started.current.at);
    started.current = null;
  }, [shown, read]);
  return { query: state?.read === read ? state.query : { status: 'loading' }, retry };
}

/**
 * The minutes each side of the asked time that the server searches (04 §2.5), for M23's words; read once, and
 * again when `attempt` changes (Try again). Null until it is read, so the caller keeps the design's default; a
 * later failed read keeps what was read.
 */
export function useSearchWindowMin(attempt = 0): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(
    () =>
      startRead(
        (signal) =>
          getSearchTimeWindow(getSupabase(), signal).then(
            (result) => (result.error === null ? result.data : null),
            () => null,
          ),
        (read: number | null) => setMinutes((last) => read ?? last),
      ),
    [attempt],
  );
  return minutes;
}

/** Up to three campuses the member chose, newest first (05 M22), and a way to read them again. */
export function useRecentCampuses(): { query: RecentCampusesQuery; retry: () => void } {
  const [query, setQuery] = useState<RecentCampusesQuery>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(
    () =>
      startRead(
        (signal) =>
          getMyRecentCampuses(getSupabase(), signal).then(
            campusesQuery,
            (): RecentCampusesQuery => FAILED,
          ),
        setQuery,
      ),
    [attempt],
  );
  const retry = useCallback(() => {
    setQuery(retrying);
    setAttempt((count) => count + 1);
  }, []);
  return { query, retry };
}

/**
 * The member's newest recent point (get_my_recent_pins, newest first), as M22's pickup or drop-off: no Home point
 * exists yet (02 has no row for it), so the last used point is what 05 M22 Accept prefills. Null while it reads,
 * for a failed read and for a member with none. Personal data: state only, never logged.
 */
export function useRecentPickup(): FindPlace | null {
  const [place, setPlace] = useState<FindPlace | null>(null);
  useEffect(
    () =>
      startRead(
        (signal) =>
          getMyRecentPins(getSupabase(), signal).then(
            (result) => (result.error === null ? (result.data[0] ?? null) : null),
            () => null,
          ),
        (pin) =>
          setPlace(
            pin === null ? null : { label: pin.label, lat: pin.point.lat, lng: pin.point.lng },
          ),
      ),
    [],
  );
  return place;
}
