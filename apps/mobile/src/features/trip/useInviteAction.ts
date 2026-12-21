// The driver's Invite on M28 (05 M28, S0-104, S0-109; 03 §4.5): one tap asks for the invite quote of the pin
// and, when the stop keeps the promise, sends create_invite on it at once (I1). Only a quote that breaks the
// promise waits in `late` for "Invite anyway?", and only that yes sends `ackLateRisk` (the search
// rows never carry it, decided 18 Dec 2026). One key per send (useWrite). route_changed, quote_expired and an
// unmatched late risk ask for one new quote and send again, once; duplicate_request means already invited;
// not_found drops the row, unless create_invite names the trip (field trip_id): then the trip is gone and the
// rows stay; any other refusal is shown. No note and no price are sent; no name is logged.
import { createInvite, quoteInvite, type InviteQuote, type PassengerPin } from '@cousj/api-client';
import { useCallback, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from './request-mutations';

const UNKNOWN: AppError = { code: 'unknown', params: {} };
const STALE: ReadonlySet<AppError['code']> = new Set([
  'route_changed',
  'quote_expired',
  'late_risk_not_acknowledged',
]);

export interface LateAsk {
  pin: PassengerPin;
  quote: InviteQuote;
}

export type InviteFailure =
  { kind: 'gone' } | { kind: 'tripGone' } | { kind: 'error'; error: AppError };

type Quoted = { ok: true; quote: InviteQuote } | { ok: false; error: AppError };
type Sent = { ok: true } | { ok: false; error: AppError };

export function useInviteAction(
  tripId: string,
  rows: { markInvited: (pinId: string) => void; dropPin: (pinId: string) => void },
): {
  busy: boolean;
  late: LateAsk | null;
  failure: InviteFailure | null;
  sent: { pinId: string; name: string } | null;
  invite: (pin: PassengerPin) => void;
  confirmLate: () => void;
  cancelLate: () => void;
  clearSent: () => void;
} {
  const { run: runQuote } = useWrite();
  const { run: runSend } = useWrite();
  const [busy, setBusy] = useState(false);
  const [late, setLate] = useState<LateAsk | null>(null);
  const [failure, setFailure] = useState<InviteFailure | null>(null);
  const [sent, setSent] = useState<{ pinId: string; name: string } | null>(null);
  const flight = useRef(false);
  const { markInvited, dropPin } = rows;

  const refuse = useCallback(
    (pin: PassengerPin, error: AppError) => {
      if (error.code === 'not_found' && error.params?.['field'] === 'trip_id') {
        setFailure({ kind: 'tripGone' });
      } else if (error.code === 'not_found') {
        dropPin(pin.id);
        setFailure({ kind: 'gone' });
      } else {
        setFailure({ kind: 'error', error });
      }
    },
    [dropPin],
  );

  const run = useCallback(
    async (pin: PassengerPin, held: { quote: InviteQuote; ack: boolean } | null) => {
      let hold = held;
      for (let round = 0; round < 2; round += 1) {
        let quote = hold?.quote ?? null;
        if (quote === null) {
          const asked = await runQuote(
            pin.id,
            async (_key, signal): Promise<Quoted> => {
              try {
                const result = await quoteInvite(
                  getSupabase(),
                  { tripId, passengerRequestId: pin.id },
                  signal,
                );
                return result.error === null
                  ? { ok: true, quote: result.data }
                  : { ok: false, error: appError(result.error) };
              } catch {
                return { ok: false, error: UNKNOWN };
              }
            },
            () => true,
          );
          if (asked === null) return;
          if (!asked.ok) return refuse(pin, asked.error);
          if (asked.quote.breaksPromise) return setLate({ pin, quote: asked.quote });
          quote = asked.quote;
        }
        const routeQuoteId = quote.quoteId;
        const ackLateRisk = hold?.ack ?? false;
        const answer = await runSend(
          JSON.stringify([tripId, pin.id, routeQuoteId, ackLateRisk]),
          async (clientRequestId, signal): Promise<Sent> => {
            try {
              const result = await createInvite(
                getSupabase(),
                { tripId, passengerRequestId: pin.id, routeQuoteId, ackLateRisk, clientRequestId },
                signal,
              );
              return result.error === null
                ? { ok: true }
                : { ok: false, error: appError(result.error) };
            } catch {
              return { ok: false, error: UNKNOWN };
            }
          },
          (done) => done.ok,
        );
        if (answer === null) return;
        if (answer.ok) {
          markInvited(pin.id);
          return setSent({
            pinId: pin.id,
            name: `${pin.passenger.firstName} ${pin.passenger.lastName}`,
          });
        }
        if (answer.error.code === 'duplicate_request') return markInvited(pin.id);
        if (round === 0 && STALE.has(answer.error.code)) {
          hold = null;
          continue;
        }
        return refuse(pin, answer.error);
      }
    },
    [tripId, runQuote, runSend, refuse, markInvited],
  );

  const start = useCallback(
    (pin: PassengerPin, held: { quote: InviteQuote; ack: boolean } | null) => {
      if (flight.current) return;
      flight.current = true;
      setBusy(true);
      setFailure(null);
      void run(pin, held).finally(() => {
        flight.current = false;
        setBusy(false);
      });
    },
    [run],
  );

  const invite = useCallback(
    (pin: PassengerPin) => {
      setLate(null);
      start(pin, null);
    },
    [start],
  );
  const confirmLate = useCallback(() => {
    if (late === null) return;
    setLate(null);
    start(late.pin, { quote: late.quote, ack: true });
  }, [late, start]);
  const cancelLate = useCallback(() => setLate(null), []);
  const clearSent = useCallback(() => setSent(null), []);

  return { busy, late, failure, sent, invite, confirmLate, cancelLate, clearSent };
}
