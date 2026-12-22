// Home's read (05 M11 Reads, §7.2 ['home']; B30): get_home through @cousj/api-client, under the 10 s limit,
// read again each time Home is focused and each time the app returns to the foreground with Home on top (a request
// answered, a seat booked, a trip edited or started elsewhere shows on return). A failed read keeps nothing: Home then draws the card at rest, which needs no read (S0-88).
// useHomeBell is the bell's unread count (get_unread_counts, B25), read again on the same returns.
import { getHome, type Home } from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { getSupabase } from '../../lib/supabase';
import { useBellCount } from '../notifications';

const READ_TIMEOUT_MS = 10_000;

export type HomeQuery =
  | { status: 'loading' }
  | { status: 'error' }
  // readAt: when the answer came, Home's clock for "Today" and "Tomorrow" (a tab left open overnight).
  // stale: a re-read on return to the foreground failed; the last Home stays, without what needs the connection
  // (the T−60 status line and Open trip day, S0-88); the next answer clears it.
  | { status: 'ready'; home: Home; readAt: Date; stale?: boolean };

export function useHome(): HomeQuery {
  const [query, setQuery] = useState<HomeQuery>({ status: 'loading' });
  useFocusEffect(
    useCallback(() => {
      let live = true;
      let controller: AbortController | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const read = (foreground: boolean) => {
        // A read still running is dropped for the newer one.
        controller?.abort();
        clearTimeout(timer);
        const own = new AbortController();
        controller = own;
        timer = setTimeout(() => own.abort(), READ_TIMEOUT_MS);
        void getHome(getSupabase(), own.signal)
          .then(
            (result): HomeQuery | 'offline' =>
              result.error === null
                ? { status: 'ready', home: result.data, readAt: new Date(), stale: false }
                : { status: 'error' },
            // A throw or a timeout: no answer at all (offline); a refusal is an answer and keeps nothing.
            (): HomeQuery | 'offline' => 'offline',
          )
          .then((next) => {
            if (!live || controller !== own) return;
            // A re-read on return to the foreground that gets no answer keeps what Home shows, marked stale, with
            // today's clock (the title's "Today"/"Tomorrow" must not stay on the old day); every other failure
            // keeps nothing (the card at rest, S0-88).
            setQuery((last) =>
              next !== 'offline'
                ? next
                : foreground && last.status === 'ready'
                  ? { ...last, readAt: new Date(), stale: true }
                  : { status: 'error' },
            );
          });
      };
      read(false);
      // Back from the background with Home still on top: the driver may have tapped Start trip meanwhile, and focus
      // does not fire again (the ride status line, S0-86).
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') read(true);
      });
      return () => {
        live = false;
        controller?.abort();
        clearTimeout(timer);
        subscription.remove();
      };
    }, []),
  );
  return query;
}

/** Home's bell: the unread inbox rows, 0 until the first read answers; read again each time Home regains focus. */
export function useHomeBell(): number {
  const client = useMemo(() => getSupabase(), []);
  const { count, refetch } = useBellCount(client);
  // The bell's own mount makes the first read: the first focus, which comes with it, asks for no second one.
  const mounted = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (mounted.current) refetch();
      else mounted.current = true;
    }, [refetch]),
  );
  return count ?? 0;
}
