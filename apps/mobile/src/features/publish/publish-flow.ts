// M20's Publish, with M38 inside it (05 M20 Writes and States, S0-103; 03 §4.2; 08 §20.8). Publish takes a valid
// quote and sends publish_trip with one idempotency key for this publish, made at the first tap and kept across
// its retries (the consent, a new quote), so a second tap or a retry makes one trip (05 M20 Accept); a tap while
// a step runs does nothing. publish_trip's refusals lead on: live_consent_required opens M38, whose Share my
// location records the grant of the text shown and publishes again (Not now publishes nothing and records
// nothing); driver_attestation_required sends the driver to M08 (05 M08, S0-81); quote_expired asks a new quote
// and publishes again, once. Any other refusal, or a quote that cannot be had, is the flow's error, which the
// route shows. A publish whose answer never came (no network, a timeout, an unknown fault) may have made the
// trip, so its key and quote are held (PublishDraftProvider, while the form is unchanged) and the next publish sends
// that exact pair first: idem_begin replays the stored answer before any check of the quote (03 §1.4). The server's
// quote_expired means nothing was stored, so a new quote goes with the same key. The calls are ports, so the route passes the api-client's and the tests their fakes. Each call
// runs under 05 §4.4's 10 s limit; a flow left behind (the screen gone) aborts what runs and drops its answer.
import type { ConsentRecord, PriceChoice, PublishedTrip, RpcResult } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import type { QuoteOutcome } from './quote';

export const PUBLISH_LIMIT_MS = 10_000;

/** What a publish was sent with. */
export interface SentPublish {
  key: string;
  quoteId: string;
  /** The cost share choice sent, left out for none: a retry is the same publish only with the same one. */
  price?: PriceChoice;
}

/** Where the publish whose answer is not known is kept: longer than the page that sent it. */
export interface UnansweredPublish {
  read: () => SentPublish | null;
  keep: (sent: SentPublish | null) => void;
}

export interface PublishFlowDeps {
  unanswered?: UnansweredPublish;
  /** A quote that has not expired, or why there is none; `force` asks a new one. */
  fresh: (options?: { force?: boolean }) => Promise<QuoteOutcome>;
  /** The cost share choice a new publish sends (B71); none where left out. */
  price?: PriceChoice | null;
  /** publish_trip for the form, with this quote, key and choice. */
  publish: (
    quoteId: string,
    clientRequestId: string,
    price: PriceChoice | null,
    signal: AbortSignal,
  ) => Promise<RpcResult<PublishedTrip>>;
  /** record_consent('live_location', version, 'grant'). */
  grant: (version: string, signal: AbortSignal) => Promise<RpcResult<ConsentRecord>>;
  /** A new idempotency key (a UUID). */
  newKey: () => string;
}

export type PublishFlowState =
  | { step: 'idle' }
  | { step: 'publishing' }
  | { step: 'consent'; error?: AppError }
  | { step: 'granting' }
  | { step: 'attestation' }
  | { step: 'failed'; error: AppError }
  /** The first trip and when it leaves; none when a weekly publish has no date inside the horizon yet (B29). */
  | { step: 'published'; tripId: string | null; firstDepartureAt: string | null };

// A call that threw, or an answer with no trip: nothing of it is kept.
const UNKNOWN: AppError = { code: 'unknown', params: {} };

/** The answers that leave it unknown whether the trip was made. */
const NO_ANSWER: ReadonlySet<AppError['code']> = new Set([
  'network',
  'timeout',
  'edge_blocked',
  'unknown',
]);

/** The error as the screens read it: the code and its values, nothing else of the answer. */
function asAppError(error: { code: AppError['code']; params?: Record<string, unknown> }): AppError {
  return { code: error.code, params: { ...(error.params ?? {}) } };
}

export function usePublishFlow(deps: PublishFlowDeps): {
  state: PublishFlowState;
  publish: () => Promise<void>;
  accept: (version: string) => Promise<void>;
  notNow: () => void;
  /** Back to idle after an error was shown, or after the driver came back from M08. */
  reset: () => void;
} {
  const [state, setState] = useState<PublishFlowState>({ step: 'idle' });
  const latest = useRef(deps);
  useEffect(() => {
    latest.current = deps;
  });
  const key = useRef<string | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  const controllers = useRef(new Set<AbortController>());

  useEffect(() => {
    alive.current = true;
    const running = controllers.current;
    return () => {
      alive.current = false;
      running.forEach((controller) => controller.abort());
    };
  }, []);

  /** Runs one call under the limit; the controller is aborted when the screen goes. */
  const limited = useCallback(async <T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> => {
    const controller = new AbortController();
    controllers.current.add(controller);
    const timer = setTimeout(() => controller.abort(), PUBLISH_LIMIT_MS);
    try {
      return await call(controller.signal);
    } finally {
      clearTimeout(timer);
      controllers.current.delete(controller);
    }
  }, []);

  const set = useCallback((next: PublishFlowState) => {
    if (alive.current) setState(next);
  }, []);

  /** One publish of this key, with one new quote after quote_expired. */
  const send = useCallback(async (): Promise<void> => {
    const { fresh, publish, newKey, unanswered } = latest.current;
    const kept = unanswered?.read() ?? null;
    // Worked out from flags and cars read since, the choice could differ from the one the kept key went with.
    const price = (kept === null ? latest.current.price : kept.price) ?? null;
    key.current = kept?.key ?? key.current ?? newKey();
    const clientRequestId = key.current;
    set({ step: 'publishing' });
    try {
      let got: QuoteOutcome | null = kept === null ? await fresh() : null;
      for (let attempt = 0; ; attempt += 1) {
        if (got !== null && got.error !== null) {
          set({ step: 'failed', error: asAppError(got.error) });
          return;
        }
        const quoteId = got === null ? (kept as SentPublish).quoteId : got.quote.quoteId;
        // Held before it goes: a page left while it runs never hears the answer.
        unanswered?.keep({ key: clientRequestId, quoteId, ...(price === null ? {} : { price }) });
        const result = await limited((signal) => publish(quoteId, clientRequestId, price, signal));
        if (!alive.current) return;
        if (result.error === null) {
          const [tripId] = result.data.tripIds;
          key.current = null;
          unanswered?.keep(null);
          // A one-off publish makes its trip; a series may have none yet (it starts later, or every date is skipped).
          set(
            tripId === undefined && result.data.seriesId === null
              ? { step: 'failed', error: UNKNOWN }
              : {
                  step: 'published',
                  tripId: tripId ?? null,
                  firstDepartureAt: result.data.firstDepartureAt,
                },
          );
          return;
        }
        const { code } = result.error;
        if (!NO_ANSWER.has(code)) unanswered?.keep(null);
        if (code === 'quote_expired' && attempt === 0) {
          got = await fresh({ force: true });
          continue;
        }
        if (code === 'live_consent_required') set({ step: 'consent' });
        else if (code === 'driver_attestation_required') set({ step: 'attestation' });
        else set({ step: 'failed', error: asAppError(result.error) });
        return;
      }
    } catch {
      // A call that threw (review round 1): the key stays, so Publish again is the same publish.
      set({ step: 'failed', error: UNKNOWN });
    }
  }, [limited, set]);

  const publish = useCallback(async (): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    try {
      await send();
    } finally {
      busy.current = false;
    }
  }, [send]);

  const accept = useCallback(
    async (version: string): Promise<void> => {
      if (busy.current) return;
      busy.current = true;
      try {
        set({ step: 'granting' });
        let refusal: AppError | null;
        try {
          const result = await limited((signal) => latest.current.grant(version, signal));
          refusal = result.error === null ? null : asAppError(result.error);
        } catch {
          refusal = UNKNOWN;
        }
        if (!alive.current) return;
        if (refusal !== null) {
          set({ step: 'consent', error: refusal });
          return;
        }
        await send();
      } finally {
        busy.current = false;
      }
    },
    [limited, send, set],
  );

  // Neither stops a call that runs: its outcome leads on (review round 1). Not now answers M38 only, so one
  // that comes after the sheet has gone leaves a published or refused publish as it is.
  const notNow = useCallback(() => {
    if (!busy.current && alive.current)
      setState((now) => (now.step === 'consent' ? { step: 'idle' } : now));
  }, []);
  const reset = useCallback(() => {
    if (!busy.current) set({ step: 'idle' });
  }, [set]);

  return { state, publish, accept, notNow, reset };
}
