// Home's read (05 M11 Reads, §7.2 ['home']; B30): get_home through @cousj/api-client, under the 10 s limit,
// read again each time Home is focused and each time the app returns to the foreground with Home on top (a request
// answered, a seat booked, a trip edited or started elsewhere shows on return). A failed first read keeps nothing: Home then draws the card at rest, which needs no read (S0-88); a failed re-read keeps what is shown.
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
  | { status: 'ready'; home: Home; readAt: Date };

export function useHome(): HomeQuery {
  const [query, setQuery] = useState<HomeQuery>({ status: 'loading' });
  useFocusEffect(
    useCallback(() => {
      let live = true;
      let controller: AbortController | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const read = () => {
        // A read still running is dropped for the newer one.
        controller?.abort();
        clearTimeout(timer);
        const own = new AbortController();
        controller = own;
        timer = setTimeout(() => own.abort(), READ_TIMEOUT_MS);
        void getHome(getSupabase(), own.signal)
          .then(
            (result): HomeQuery =>
              result.error === null
                ? { status: 'ready', home: result.data, readAt: new Date() }
                : { status: 'error' },
            (): HomeQuery => ({ status: 'error' }),
          )
          .then((next) => {
            if (!live || controller !== own) return;
            // A re-read that fails, on focus or on return to the foreground, leaves what Home already shows: the
            // member may be offline at the kerb, and the next focus or return reads again (05 M11 S0-88, §4.1
            // S-ERR "with data loaded earlier, the data stays"). Its clock moves on, so "Today" and "Tomorrow" are
            // those of now, not of the evening the data was read. A first read that fails is `error`; Home then
            // draws the card at rest, which needs no read.
            setQuery((shown) =>
              next.status === 'error' && shown.status === 'ready'
                ? { ...shown, readAt: new Date() }
                : next,
            );
          });
      };
      read();
      // Back from the background with Home still on top: the driver may have tapped Start trip meanwhile, and focus
      // does not fire again (the ride status line, S0-86).
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') read();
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

/** The bell of Home and Trips: the unread inbox rows, 0 until the first read answers; read again on each return. */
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
