// The trip day's live refresh (B38 part 1d; 05 §8, D7): while the screen is in view it joins trip:<id> and reads the
// trip again (`onChanged`) on each trip.updated, so a booking, a cancel, an edit or an arrival shows without a pull.
// roster.changed (a seat entered or left, B38 part 1e) reads it again too: the server also sends trip.updated for it,
// so the second read only repeats the first, and a read that is still running is dropped for the newer one (useTrip).
// The topic carries no data, so nothing is lost by a missed event as long as the trip is read again after a gap:
// that is when a lost topic joins again, and when the screen comes back into view after being away (the channel
// is removed on blur), and when the topic first joins, since a change made after useTrip's read and before the join
// was never sent to this client (Opus critique round 1, finding 1).
// `join` (default true) is false where the viewer is not the trip's driver or a booked passenger (M26 for a
// requester, 05 §8): the server lets only those two into trip:<id> (08 §6.8), so a refused join would only be
// tried again by realtime-js. With `join` false nothing is joined, and the page still reads again on coming back
// into view. `join` turning true after the first read (the read says who the viewer is) joins without a read of
// its own: the join reads; nor does a new trip id (useTrip reads it).
// It returns whether the screen is in view.
import { subscribeTrip } from '@cousj/api-client';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

export function useTripTopic(tripId: string, onChanged: () => void, join = true): boolean {
  // The newest callback is called, so a new `onChanged` does not leave and join the topic again.
  const latest = useRef(onChanged);
  useEffect(() => {
    latest.current = onChanged;
  }, [onChanged]);

  // In view or not, and the read on coming back into view: this effect depends on nothing that changes while the
  // screen stays, so a new trip id or a `join` that turns on or off is never taken for a return into view, and a
  // return into view always reads, whatever `join` became while away.
  const [inView, setInView] = useState(false);
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) latest.current();
      seen.current = true;
      setInView(true);
      return () => setInView(false);
    }, []),
  );

  useEffect(() => {
    if (!inView || !join) return undefined;
    const topic = subscribeTrip(getSupabase(), tripId, {
      onUpdated: () => latest.current(),
      onRosterChanged: () => latest.current(),
      onStatus: (status) => {
        if (status === 'joined') latest.current();
      },
    });
    return () => topic?.unsubscribe();
  }, [inView, join, tripId]);
  return inView;
}
