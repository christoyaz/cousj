// The driver's trip writes and the cancel terms as hooks (B36 part 4c; 05 §2: a screen calls hooks, the hooks call
// the api-client; 05 M30, M31). useCancelTerms reads get_cancel_terms for the trip each time M31's sheet opens:
// the terms are the server's, never computed here (05 M31 Accept). useUpdateTrip sends update_trip (M30's Save
// changes) with the edit_seq the driver saw (05 S-STALE: another edit since is version_conflict), the seats and the
// note, and (DS-09) a new departure or promise with the quote useEditQuote got for it and the driver's yes to a
// late arrival; useCancelTrip sends cancel_trip, and useRemovePassenger remove_passenger, with the reason and the
// acknowledgement of the terms shown. Each under 05 §4.4's 10 s, one idempotency key per thing asked (request-mutations' useWrite,
// 03 §4.5). The note and the reason text are personal data: sent, never logged.
import {
  cancelBooking,
  cancelTrip,
  endTripSeries,
  getCancelTerms,
  getTripCarId,
  getTripSeries,
  getWeeklySeat,
  quoteEdit,
  removePassenger,
  updateTrip,
  updateTripSeries,
  type CancelTerms,
  type DriverCancelReason,
  type EditQuote,
  type SeriesPatch,
  type TripSeries,
  type WeeklySeat,
} from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { appError, useWrite } from './request-mutations';

const LIMIT_MS = 10_000;
const UNKNOWN: AppError = { code: 'unknown', params: {} };

export type TermsQuery =
  | { status: 'loading' }
  | { status: 'error'; error: AppError }
  | { status: 'ready'; terms: CancelTerms };

/** The trip's cancel terms (the driver's), read each time `open` turns true; loading until the answer. */
export function useCancelTerms(
  tripId: string,
  open: boolean,
): { query: TermsQuery; refetch: () => void } {
  return useTermsRead('tripId', tripId, open);
}

/** The seat's cancel terms (the passenger's, by booking), read each time `open` turns true. */
export function useBookingCancelTerms(
  bookingId: string,
  open: boolean,
): { query: TermsQuery; refetch: () => void } {
  return useTermsRead('bookingId', bookingId, open);
}

function useTermsRead(
  kind: 'tripId' | 'bookingId',
  id: string,
  open: boolean,
): { query: TermsQuery; refetch: () => void } {
  // Each opening and each refetch is its own read: an answer is kept with the read it belongs to, so a sheet
  // opened again never shows the last opening's terms.
  const [opens, setOpens] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpens((count) => count + 1);
  }
  const [attempt, setAttempt] = useState(0);
  const read = `${id}:${String(opens)}:${String(attempt)}`;
  const [state, setState] = useState<{ read: string; query: TermsQuery } | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    const target = kind === 'tripId' ? { tripId: id } : { bookingId: id };
    void getCancelTerms(getSupabase(), target, controller.signal)
      .then(
        (result): TermsQuery =>
          result.error === null
            ? { status: 'ready', terms: result.data }
            : { status: 'error', error: appError(result.error) },
        (): TermsQuery => ({ status: 'error', error: UNKNOWN }),
      )
      .then((query) => {
        if (live) setState({ read, query });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [kind, id, open, read]);
  const refetch = useCallback(() => setAttempt((count) => count + 1), []);
  return { query: state?.read === read ? state.query : { status: 'loading' }, refetch };
}

export type WeeklyQuery =
  | { status: 'loading' }
  | { status: 'none' }
  | { status: 'ready'; seat: WeeklySeat }
  | { status: 'error'; error: AppError };

/** The refusals that say this seat has no weekly stop; any other failure leaves it unknown. */
const NOT_WEEKLY = new Set(['invalid_input', 'invalid_state', 'not_found']);

/**
 * The seat's standing weekly booking, read each time `open` turns true. Until it answers, a cancel could leave a
 * weekly seat renewing with no way back to stop it, so a fault is its own state and is read again.
 */
export function useWeeklySeat(
  bookingId: string,
  open: boolean,
): { query: WeeklyQuery; refetch: () => void } {
  const [opens, setOpens] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpens((count) => count + 1);
  }
  const [attempt, setAttempt] = useState(0);
  const read = `${bookingId}:${String(opens)}:${String(attempt)}`;
  const [state, setState] = useState<{ read: string; query: WeeklyQuery } | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    void getWeeklySeat(getSupabase(), bookingId, controller.signal)
      .then(
        (result): WeeklyQuery => {
          if (result.error === null) return { status: 'ready', seat: result.data.seat };
          return NOT_WEEKLY.has(result.error.code)
            ? { status: 'none' }
            : { status: 'error', error: appError(result.error) };
        },
        (): WeeklyQuery => ({ status: 'error', error: UNKNOWN }),
      )
      .then((query) => {
        if (live) setState({ read, query });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [bookingId, open, read]);
  const refetch = useCallback(() => setAttempt((count) => count + 1), []);
  return { query: state?.read === read ? state.query : { status: 'loading' }, refetch };
}

export type UpdateTripResult =
  { ok: true; editSeq: number; notified: number } | { ok: false; error: AppError };

/** What M30 changes: the seats, the note (trimmed; null clears it), the departure and the promise (DS-09; these
 * two need the quote of `useEditQuote`, and so does the pin, the driver's new point from M17 with its label). */
export interface EditPatch {
  seatsTotal?: number;
  notes?: string | null;
  departureAt?: Date;
  latestArrivalAt?: Date;
  /** The trip's new point (the start to a campus, the end from it), as M17 snapped it. */
  pin?: { lat: number; lng: number; label: string };
  /** X1: another of the driver's own cars. */
  vehicleId?: string;
}

/** What update_trip is sent beside the patch: the quote a time needs, and the driver's yes to a late arrival. */
export interface UpdateTripInput {
  tripId: string;
  expectedEditSeq: number;
  patch: EditPatch;
  routeQuoteId?: string;
  ackLateRisk?: boolean;
}

/** M30's Save changes. */
export function useUpdateTrip(): {
  submitting: boolean;
  update: (input: UpdateTripInput) => Promise<UpdateTripResult | null>;
} {
  const { submitting, run } = useWrite();
  const update = useCallback(
    (input: UpdateTripInput) =>
      run(
        JSON.stringify([
          input.tripId,
          input.expectedEditSeq,
          input.patch,
          input.routeQuoteId ?? null,
          input.ackLateRisk === true,
        ]),
        async (clientRequestId, signal): Promise<UpdateTripResult> => {
          try {
            const result = await updateTrip(
              getSupabase(),
              {
                tripId: input.tripId,
                expectedEditSeq: input.expectedEditSeq,
                patch: input.patch,
                routeQuoteId: input.routeQuoteId ?? null,
                ackLateRisk: input.ackLateRisk === true,
                clientRequestId,
              },
              signal,
            );
            return result.error === null
              ? { ok: true, editSeq: result.data.editSeq, notified: result.data.notified }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, update };
}

export type EditQuoteResult = { ok: true; quote: EditQuote } | { ok: false; error: AppError };

/** M30's quote of a new departure (trip-quote `edit`; 03 §4.3), under the same time limit; the page that goes aborts it. */
export function useEditQuote(): {
  quoting: boolean;
  quote: (input: {
    tripId: string;
    departureAt: Date;
    pin?: { lat: number; lng: number };
  }) => Promise<EditQuoteResult | null>;
} {
  const { submitting, run } = useWrite();
  const quote = useCallback(
    (input: { tripId: string; departureAt: Date; pin?: { lat: number; lng: number } }) =>
      run(
        JSON.stringify([input.tripId, input.departureAt, input.pin ?? null]),
        async (_clientRequestId, signal): Promise<EditQuoteResult> => {
          try {
            const result = await quoteEdit(getSupabase(), input, signal);
            return result.error === null
              ? { ok: true, quote: result.data }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        () => true,
      ),
    [run],
  );
  return { quoting: submitting, quote };
}

export type CancelTripResult =
  { ok: true; late: boolean; refundedBookings: number } | { ok: false; error: AppError };

/** M31's Cancel trip for the driver: the reason (null when none is asked), its text, and the late acknowledgement. */
export function useCancelTrip(): {
  submitting: boolean;
  cancel: (input: {
    tripId: string;
    reasonCode: DriverCancelReason | null;
    reasonText: string;
    ackLate: boolean;
  }) => Promise<CancelTripResult | null>;
} {
  const { submitting, run } = useWrite();
  const cancel = useCallback(
    (input: {
      tripId: string;
      reasonCode: DriverCancelReason | null;
      reasonText: string;
      ackLate: boolean;
    }) => {
      const sent = { ...input, reasonText: input.reasonText.trim() };
      return run(
        JSON.stringify([sent.tripId, sent.reasonCode, sent.reasonText, sent.ackLate]),
        async (clientRequestId, signal): Promise<CancelTripResult> => {
          try {
            const result = await cancelTrip(getSupabase(), { ...sent, clientRequestId }, signal);
            return result.error === null
              ? { ok: true, late: result.data.late, refundedBookings: result.data.refundedBookings }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      );
    },
    [run],
  );
  return { submitting, cancel };
}

export type RemovePassengerResult = { ok: true; late: boolean } | { ok: false; error: AppError };

/** M31's Remove passenger for the driver: the reason (null when none is asked), its text, and the late acknowledgement. */
export function useRemovePassenger(): {
  submitting: boolean;
  remove: (input: {
    bookingId: string;
    reasonCode: DriverCancelReason | null;
    reasonText: string;
    ackLate: boolean;
  }) => Promise<RemovePassengerResult | null>;
} {
  const { submitting, run } = useWrite();
  const remove = useCallback(
    (input: {
      bookingId: string;
      reasonCode: DriverCancelReason | null;
      reasonText: string;
      ackLate: boolean;
    }) => {
      const sent = { ...input, reasonText: input.reasonText.trim() };
      return run(
        JSON.stringify([sent.bookingId, sent.reasonCode, sent.reasonText, sent.ackLate]),
        async (clientRequestId, signal): Promise<RemovePassengerResult> => {
          try {
            const result = await removePassenger(
              getSupabase(),
              { ...sent, clientRequestId },
              signal,
            );
            return result.error === null
              ? { ok: true, late: result.data.late }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      );
    },
    [run],
  );
  return { submitting, remove };
}

export type CancelBookingResult = { ok: true; late: boolean } | { ok: false; error: AppError };

/** M31's Cancel my seat for the passenger: the late acknowledgement is true only once the notice was shown. */
export function useCancelBooking(): {
  submitting: boolean;
  cancel: (input: {
    bookingId: string;
    ackLate: boolean;
    weekly?: boolean;
  }) => Promise<CancelBookingResult | null>;
} {
  const { submitting, run } = useWrite();
  const cancel = useCallback(
    (input: { bookingId: string; ackLate: boolean; weekly?: boolean }) =>
      run(
        JSON.stringify([input.bookingId, input.ackLate, input.weekly === true]),
        async (clientRequestId, signal): Promise<CancelBookingResult> => {
          try {
            const result = await cancelBooking(
              getSupabase(),
              { ...input, clientRequestId },
              signal,
            );
            return result.error === null
              ? { ok: true, late: result.data.late }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, cancel };
}

/**
 * The trip's weekly series, read each time `open` turns true. Null while it loads, for a one-off trip and when the
 * read fails: the sheet then offers only this trip.
 */
export function useTripSeries(tripId: string, open: boolean, attempt = 0): TripSeries | null {
  // Each opening is its own read, as the terms': a sheet opened again never shows the last opening's series.
  const [opens, setOpens] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpens((count) => count + 1);
  }
  const read = `${tripId}:${String(opens)}:${String(attempt)}`;
  const [state, setState] = useState<{ read: string; series: TripSeries | null } | null>(null);
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    void getTripSeries(getSupabase(), tripId, controller.signal)
      .then(
        (result) => (result.error === null ? result.data.series : null),
        () => null,
      )
      .then((series) => {
        if (live) setState({ read, series });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, open, read]);
  return state?.read === read ? state.series : null;
}

/**
 * X1: the car the trip has now, read again with each version of the trip. Undefined until that read answers, after
 * one that failed, and while `version` is null (the extra off, or no trip to edit).
 */
export function useTripCarId(tripId: string, version: number | null): string | null | undefined {
  const read = version === null ? null : `${tripId}:${String(version)}`;
  const [state, setState] = useState<{ read: string; vehicleId: string | null } | null>(null);
  useEffect(() => {
    if (read === null) return undefined;
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LIMIT_MS);
    void getTripCarId(getSupabase(), tripId, controller.signal)
      .then(
        (result) => {
          if (live && result.error === null) setState({ read, ...result.data });
        },
        () => undefined,
      )
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [tripId, read]);
  return state !== null && state.read === read ? state.vehicleId : undefined;
}

/** end_trip_series, cancelling the trips that have not left; the same idempotency rule as a cancel. */
export function useEndSeries(): {
  submitting: boolean;
  end: (input: {
    seriesId: string;
    reasonCode: DriverCancelReason | null;
    reasonText: string;
    ackLate: boolean;
  }) => Promise<CancelTripResult | null>;
} {
  const { submitting, run } = useWrite();
  const end = useCallback(
    (input: {
      seriesId: string;
      reasonCode: DriverCancelReason | null;
      reasonText: string;
      ackLate: boolean;
    }) => {
      const sent = { ...input, reasonText: input.reasonText.trim() };
      return run(
        JSON.stringify([sent.seriesId, sent.reasonCode, sent.reasonText, sent.ackLate]),
        async (clientRequestId, signal): Promise<CancelTripResult> => {
          try {
            const result = await endTripSeries(getSupabase(), { ...sent, clientRequestId }, signal);
            return result.error === null
              ? { ok: true, late: result.data.late, refundedBookings: result.data.refundedBookings }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      );
    },
    [run],
  );
  return { submitting, end };
}

type UpdateSeriesResult = { ok: true; editSeq: number } | { ok: false; error: AppError };

/** update_trip_series for "Every Monday"; the same idempotency rule as an update. */
export function useUpdateSeries(): {
  submitting: boolean;
  update: (input: {
    seriesId: string;
    expectedEditSeq: number;
    patch: SeriesPatch;
  }) => Promise<UpdateSeriesResult | null>;
} {
  const { submitting, run } = useWrite();
  const update = useCallback(
    (input: { seriesId: string; expectedEditSeq: number; patch: SeriesPatch }) =>
      run(
        JSON.stringify([input.seriesId, input.expectedEditSeq, input.patch]),
        async (clientRequestId, signal): Promise<UpdateSeriesResult> => {
          try {
            const result = await updateTripSeries(
              getSupabase(),
              { ...input, clientRequestId },
              signal,
            );
            return result.error === null
              ? { ok: true, editSeq: result.data.editSeq }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      ),
    [run],
  );
  return { submitting, update };
}
