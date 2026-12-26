// The contest window in minutes (03 §3.12, the member setting `contest.window`), for the driver's absent sheet: it says
// the window the server will really apply, in place of a fixed "24 h" (the demo's settings make it 3 minutes). One table
// read through @cousj/api-client's getContestWindow while `wanted`, under 05 §4.4's 10 s; a read left behind when the
// screen goes is aborted and its answer dropped. A failed read leaves null (the sheet then says nothing of a length) and
// is tried again when the screen is opened again (the day screen asks while it is open).
import { getContestWindow } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

export const CONTEST_WINDOW_READ_TIMEOUT_MS = 10_000;

export function useContestWindow(wanted: boolean): number | null {
  const [minutes, setMinutes] = useState<number | null>(null);
  useEffect(() => {
    if (!wanted || minutes !== null) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONTEST_WINDOW_READ_TIMEOUT_MS);
    // A client that cannot be made or has no tables is also only "not known".
    void Promise.resolve()
      .then(() => getContestWindow(getSupabase(), controller.signal))
      .then(
        (result) => {
          if (live && result.error === null) setMinutes(result.data);
        },
        // A client set to throw: nothing it said is kept.
        () => undefined,
      )
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      controller.abort();
      clearTimeout(timer);
    };
  }, [wanted, minutes]);
  return minutes;
}
