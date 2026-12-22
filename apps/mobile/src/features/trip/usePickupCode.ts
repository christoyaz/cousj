// The passenger's pickup code (03 BK-5, `get_pickup_code`; DS-07): read through @cousj/api-client under 05 §4.4's
// 10 s once trip day asks for it, and read again whenever the trip page is read again (the caller passes the page as
// `readToken`) or the seat's status changes: a seat the driver boarded by code reads `used`, so the digits leave the
// screen. The passenger's own « I'm on board » tap does not use the code, so it keeps showing. A read that fails
// is tried again twice, a few seconds apart (for each read of the trip), and keeps what the seat showed before while its status is the same; with nothing shown it shows nothing
// (« I'm on board » still works). The four digits are held in this hook's state only: never logged, never stored,
// and gone with the screen.
import { getPickupCode, type PickupCode } from '@cousj/api-client';
import { useEffect, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

const READ_TIMEOUT_MS = 10_000;
const RETRY_AFTER_MS = 4_000;
const RETRIES = 2;

/** What the card shows: nothing yet (or unreadable), the digits, a code the driver used, or a closed one. */
export type PickupCodeView =
  { kind: 'none' } | { kind: 'open'; code: string } | { kind: 'used' } | { kind: 'locked' };

const NONE: PickupCodeView = { kind: 'none' };

function viewOf(answer: PickupCode, seatStatus: string): PickupCodeView {
  if (answer.codeState === 'open') {
    return answer.code === null ? NONE : { kind: 'open', code: answer.code };
  }
  // A closed code on a seat already in the car is no news to the passenger.
  if (answer.codeState === 'locked' && seatStatus === 'boarded') return NONE;
  return { kind: answer.codeState };
}

export function usePickupCode(
  bookingId: string,
  enabled: boolean,
  seatStatus: string,
  readToken: unknown,
): PickupCodeView {
  // The state names the seat and status it belongs to, so another seat's, or an older status's, code is never shown.
  const key = `${bookingId}:${seatStatus}`;
  const [state, setState] = useState<{ key: string; view: PickupCodeView } | null>(null);
  // the tries are counted for one seat, status and read of the trip: a later read of the trip starts again
  const [retry, setRetry] = useState<{ key: string; token: unknown; n: number }>({
    key,
    token: readToken,
    n: 0,
  });
  const tries = retry.key === key && retry.token === readToken ? retry.n : 0;
  useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    let later: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), READ_TIMEOUT_MS);
    void getPickupCode(getSupabase(), { bookingId }, controller.signal)
      .then(
        (answer): PickupCodeView | null =>
          answer.error === null ? viewOf(answer.data, seatStatus) : null,
        (): PickupCodeView | null => null,
      )
      .then((view) => {
        if (!live) return;
        if (view !== null) {
          setState({ key, view });
          return;
        }
        // keep what this seat showed before; with nothing, show nothing, and try again a little later
        setState((was) => (was?.key === key ? was : { key, view: NONE }));
        if (tries < RETRIES) {
          later = setTimeout(
            () => setRetry({ key, token: readToken, n: tries + 1 }),
            RETRY_AFTER_MS,
          );
        }
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      if (later !== undefined) clearTimeout(later);
      controller.abort();
    };
  }, [bookingId, enabled, key, seatStatus, readToken, tries]);
  return enabled && state !== null && state.key === key ? state.view : NONE;
}
