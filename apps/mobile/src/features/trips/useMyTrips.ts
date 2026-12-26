// M12's read (05 M12 Reads, §7.2 ['myTrips', range, role]; B36 part 4b): list_my_trips through
// @cousj/api-client, twice under 05 §4.4's 10 s: Upcoming, the next 31 days (the server's longest range), and
// Past, the last 30 (M12 Shows). The chip's side is the server's filter. A trip still running stays in Upcoming
// (splitMyTrips). A read left behind (another chip, the page gone) is aborted and its answer dropped; refetch()
// reads again, and an error stays, retrying, until the new answer comes (07 ErrorState), as useTrip does. The tab
// stays mounted, so it reads again each time it comes back into view (after a publish, a request or a cancel) and
// each time the app returns to the foreground with the tab focused (§7.2), keeping the shown rows until the new
// answer (review round 1). A read that fails over rows of the same chip keeps them and says so (§4.1 S-ERR); once the
// app is back online the list is read again (§4.1 S-OFF). It also reads again on a notification and on a join of the
// topic, as Requests and Chats do (05 §8).
import { listMyTrips, type MyTrip, type RpcResult } from '@cousj/api-client';
import { saveOfflineCards } from '../offline-card';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useReadOnNotification } from '../../lib/app-active';
import { useConnection } from '../../lib/connection';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import type { TripsFilter, TripsItem } from './screens/TripsList';
import { splitMyTrips } from './trip-items';

export const MY_TRIPS_TIMEOUT_MS = 10_000;
const DAY_MS = 86_400_000;
const UPCOMING_DAYS = 31;
const PAST_DAYS = 30;

export type MyTripsQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError; retrying: boolean }
  // refreshFailed: these rows are an earlier answer, and the latest read failed.
  | {
      status: 'ready';
      upcoming: TripsItem[];
      past: TripsItem[];
      refreshFailed: boolean;
      retrying: boolean;
    };

const FAILED: AppError = { code: 'unknown', params: {} };

function settled(upcoming: RpcResult<MyTrip[]>, past: RpcResult<MyTrip[]>): MyTripsQuery {
  if (upcoming.error !== null) return { status: 'error', error: upcoming.error, retrying: false };
  if (past.error !== null) return { status: 'error', error: past.error, retrying: false };
  return {
    status: 'ready',
    ...splitMyTrips(upcoming.data, past.data),
    refreshFailed: false,
    retrying: false,
  };
}

export function useMyTrips(filter: TripsFilter): { query: MyTripsQuery; refetch: () => void } {
  // The state names the chip it belongs to, so another side's rows are never shown under this one.
  const [state, setState] = useState<{ filter: TripsFilter; query: MyTripsQuery } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), MY_TRIPS_TIMEOUT_MS);
    const now = Date.now();
    const client = getSupabase();
    const read = (from: number, to: number) =>
      listMyTrips(
        client,
        { from: new Date(from), to: new Date(to), role: filter },
        controller.signal,
      );
    void Promise.all([read(now, now + UPCOMING_DAYS * DAY_MS), read(now - PAST_DAYS * DAY_MS, now)])
      .then(
        ([upcoming, past]) => {
          // X7: keep the offline cards from what was just read (05 §9.3).
          if (upcoming.error === null && past.error === null) {
            void saveOfflineCards([...upcoming.data, ...past.data], filter, new Date());
          }
          return settled(upcoming, past);
        },
        (): MyTripsQuery => ({ status: 'error', error: FAILED, retrying: false }),
      )
      .then((query) => {
        if (!live) return;
        setState((last) =>
          query.status === 'error' && last?.filter === filter && last.query.status === 'ready'
            ? { filter, query: { ...last.query, refreshFailed: true, retrying: false } }
            : { filter, query },
        );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [filter, attempt]);
  const refetch = useCallback(() => {
    setState((last) =>
      last !== null &&
      (last.query.status === 'error' || (last.query.status === 'ready' && last.query.refreshFailed))
        ? { ...last, query: { ...last.query, retrying: true } }
        : last,
    );
    setAttempt((count) => count + 1);
  }, []);
  useReadOnNotification(refetch);
  // The first focus is the first read's; each later one, and each return to the foreground while focused, reads
  // again.
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) setAttempt((count) => count + 1);
      focused.current = true;
      const subscription = AppState.addEventListener('change', (next) => {
        if (next === 'active') setAttempt((count) => count + 1);
      });
      return () => subscription.remove();
    }, []),
  );
  // Back online the app reconnects by itself (05 §4.1 S-OFF): the list is read again.
  const { offline } = useConnection();
  const wasOffline = useRef(offline);
  useEffect(() => {
    if (wasOffline.current && !offline) refetch();
    wasOffline.current = offline;
  }, [offline, refetch]);
  return { query: state?.filter === filter ? state.query : { status: 'loading' }, refetch };
}
