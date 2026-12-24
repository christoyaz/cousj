// The driver's trip-day taps as a hook (05 §2: a screen calls hooks, the hooks call the api-client; 05 M36): Start
// trip, « I'm here », « Absent » and Arrived, each one write at a time under 05 §4.4's 10 s (request-mutations'
// useWrite). Each tap sends a client event id made at the first send and kept while the same tap is asked again
// after a failure, so a retry that did reach the server returns its first answer (03 §1.4); a success starts a
// new id; a success reads the trip again. The server's `too_early` comes back as a time (`opens_at`); an Arrived it finds
// early (`confirm_early_required`) is kept as `early` until the driver confirms. Nothing here logs an id or a booking.
import {
  listMyConsents,
  markAbsent,
  markBoarded,
  recordConsent,
  reportArrival,
  signalAtPickup,
  startTrip,
  submitPickupCode,
  type RpcResult,
} from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText, type AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { formatTime } from '../../lib/time';
import {
  beginLiveSharing,
  clearLiveStop,
  liveSharingTripId,
  type LiveNotShared,
  type LiveStopReason,
} from '../live/live-start';
import { locationPromptDue } from '../live/live-readiness';
import { useLiveSharing } from '../live/useLiveSharing';
import { appError, useWrite } from './request-mutations';
import {
  forgetRefusal,
  queueTap,
  useTapQueue,
  withdrawTap,
  type QueuedTap,
  type TripTaps,
} from './tap-queue';

/** The longest the grant may take (05 §4.4: a call that hears nothing for 10 s is `timeout`). */
const GRANT_LIMIT_MS = 10_000;
const UNKNOWN: AppError = { code: 'unknown', params: {} };

const REF = 'M36';
const TOO_EARLY = tk('tripday.tooEarly');
const ALREADY_RECORDED = tk('tripday.alreadyRecorded');
const WILL_SEND = tk('tripday.willSend');
const CODE_WRONG = tk('tripday.code.wrong');
const CODE_LOCKED = tk('tripday.code.locked.driver');
// What the driver reads when sharing did not start, or stopped by itself (04 §5.1, 08 L-5); the trip runs either way.
const NOT_SHARED: Record<LiveNotShared, string> = {
  services_off: tk('live.notShared.services_off'),
  permission_denied: tk('live.notShared.permission_denied'),
  precise_required: tk('live.notShared.precise_required'),
  consent_required: tk('live.notShared.consent_required'),
  unavailable: tk('live.notShared.unavailable'),
};
const STOPPED: Record<LiveStopReason, string> = {
  expired: tk('live.ended.cap'),
  restart_failed: tk('live.ended.stopped'),
  ended: tk('live.ended.stopped'),
};

/** What a refused tap shows: a sentence (key and values), or the early Arrived waiting for its confirmation. */
export type DayNotice =
  { kind: 'error'; key: string; params: Record<string, string | number> } | { kind: 'early' };

/**
 * A tap the server refused as `invalid_state` was about a trip or a seat that changed meanwhile: the day reads the
 * trip again, since it has no refresh to offer (05 §4.4).
 */
export const staleTap = (error: { code: string }): boolean => error.code === 'invalid_state';

/**
 * `recorded` is for Absent and the arrival taps, whose repeat or late tap the server refuses as `invalid_state`
 * because the mark is already there (05 §4.4: « This was already recorded. »). Those taps are also refused for a seat
 * or trip cancelled meanwhile, where the sentence is not quite true: the design row has it without exception and the
 * trip is read again either way. The other taps keep the generic sentence, as « already recorded » would be false
 * for them in the common case (a cancelled seat or trip).
 */
export function noticeOf(error: AppError, recorded = false): DayNotice {
  if (error.code === 'confirm_early_required') return { kind: 'early' };
  // a refusal that names its rule keeps its own sentence: nothing was recorded for a trip never started
  if (recorded && staleTap(error) && error.params?.['rule'] !== 'driver_not_started')
    return { kind: 'error', key: ALREADY_RECORDED, params: {} };
  if (error.code === 'too_early') {
    const opens = error.params?.['opens_at'];
    const at = typeof opens === 'string' ? new Date(opens) : undefined;
    if (at !== undefined && !Number.isNaN(at.getTime())) {
      return { kind: 'error', key: TOO_EARLY, params: { time: formatTime(at) } };
    }
  }
  const text = errorText(error, REF);
  return { kind: 'error', key: text.key, params: text.params };
}

/**
 * A trip's arrival taps as a screen shows them; the trip is read again once one got through. The newest notice
 * shows: `onRefused` lets the screen drop an older one when a kept tap is refused, and the waiting line shows
 * under any other.
 */
export function useArrivalTaps(
  tripId: string,
  onChanged: () => void,
  onRefused: (none: null) => void,
): Pick<TripTaps, 'sending'> & { refused: DayNotice | null; waiting: DayNotice | null } {
  const taps = useTapQueue(tripId);
  // a refusal shown once does not come back with the screen
  useEffect(() => () => forgetRefusal(tripId), [tripId]);
  useEffect(() => {
    if (taps.refused === null) return;
    onRefused(null);
    // a trip that changed meanwhile: the day reads it again (05 §4.4); a refused quick reply is about the chat
    if (staleTap(taps.refused) && !taps.refusedQuiet) onChanged();
  }, [taps.refused, taps.refusedQuiet, onRefused, onChanged]);
  const seen = useRef(taps.delivered);
  useEffect(() => {
    if (taps.delivered > seen.current) onChanged();
    seen.current = taps.delivered;
  }, [taps.delivered, onChanged]);
  return {
    sending: taps.sending,
    refused: taps.refused === null ? null : noticeOf(taps.refused, !taps.refusedQuiet),
    waiting: taps.waiting ? { kind: 'error', key: WILL_SEND, params: {} } : null,
  };
}

/** M38 over the day: open while the driver is asked, `recording` while the grant is on its way, `error` if it failed. */
export interface ConsentAsk {
  recording: boolean;
  error?: AppError;
  /**
   * The consent is up to date and the sheet only shows the live-location notice before the phone asks for the
   * location (08 `live.disclosure`): « Share my location » records nothing and goes on.
   */
  notice?: true;
}

export interface TripDayActions {
  busy: boolean;
  notice: DayNotice | null;
  /** The live-location consent asked again at Start trip (04 §5.1), or null when no sheet is open. */
  consent: ConsentAsk | null;
  /** Share my location: records the version shown, then asks to share again. */
  acceptConsent: (version: string) => void;
  /** Not now: the trip runs without sharing. */
  declineConsent: () => void;
  /** The position is shared for this trip now (or being started): the offer to share below is not made then. */
  sharing: boolean;
  /**
   * Whether to offer « Share my position » (04 §6.4): nothing is shared, nothing is starting and no consent sheet is
   * open. The screen shows it only in a started trip; Start trip itself shares before the trip is started.
   */
  canResume: boolean;
  /** The driver's fresh tap after the app was closed in a started trip: asks for the consent if due, then shares. */
  resume: () => void;
  start: () => void;
  here: (bookingId: string) => void;
  absent: (bookingId: string) => void;
  /** The passenger's four digits (03 BK-5): a match boards the seat; a wrong code says the tries left. */
  code: (bookingId: string, digits: string) => void;
  /** Wrong codes answered so far: the screen empties its field each time this changes. */
  codeMisses: number;
  /** The seats whose code the server closed (five wrong codes): « Picked up without code » is offered for them. */
  codeLocked: ReadonlySet<string>;
  /** Drops a wrong-code or closed-code notice (it was about the passenger the peek just left). */
  clearCodeNotice: () => void;
  /** « Picked up without code »: boards the seat but never earns the passenger the mark (03 BK-5). */
  boardWithoutCode: (bookingId: string) => void;
  /** `confirmEarly` after the driver confirmed an early tap. */
  arrived: (confirmEarly?: boolean) => void;
}

export function useTripDayActions(tripId: string, onChanged: () => void): TripDayActions {
  const { submitting, run } = useWrite();
  const [notice, setNotice] = useState<DayNotice | null>(null);
  const taps = useArrivalTaps(tripId, onChanged, setNotice);
  const [codeMisses, setCodeMisses] = useState(0);
  const [codeLocked, setCodeLocked] = useState<ReadonlySet<string>>(new Set());
  // Why sharing last stopped by itself, from live-start: it outlives this screen, so a driver who left and came
  // back (or whose app was closed and opened) still reads it (04 §5.7). A tap clears it, as it clears `notice`, except the time limit's, which goes with the trip.
  const live = useLiveSharing(tripId);
  const stopped: DayNotice | null =
    live.stopReason === undefined
      ? null
      : { kind: 'error', key: STOPPED[live.stopReason], params: {} };
  // True from the tap until begin has answered, so a second tap cannot start a second read of the consents.
  const [sharingBusy, setSharingBusy] = useState(false);
  const sharingNow = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const [consent, setConsent] = useState<ConsentAsk | null>(null);
  // One grant at a time, and one sheet per Start trip tap: a second refusal for the consent after a grant is a
  // sentence, never a second sheet.
  const granting = useRef(false);
  const askedConsent = useRef(false);
  // True while the sheet is on the screen: a grant or a Not now arrives only through it.
  const sheetOpen = useRef(false);

  // True while the open sheet is only the notice before the phone's own question: nothing is recorded by it.
  const noticeOnly = useRef(false);

  const openSheet = useCallback((notice = false) => {
    // The notice is no ask of the consent: the server's refusal may still open the consent sheet after it.
    if (!notice) askedConsent.current = true;
    sheetOpen.current = true;
    noticeOnly.current = notice;
    setConsent(notice ? { recording: false, notice: true } : { recording: false });
  }, []);

  /**
   * Whether the driver's own consent record says the sheet is due (withdrawn, or an older text), read before
   * anything asks the phone for its location, so the disclosure comes first (05 M38, §10.4). A read that fails or
   * says nothing is no answer: sharing is tried and the server's refusal (`live_consent_required`) is the backstop.
   */
  const consentDue = useCallback(async (): Promise<boolean> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GRANT_LIMIT_MS);
    try {
      const result = await listMyConsents(getSupabase(), controller.signal);
      if (result.error !== null) return false;
      const live = result.data.find((consent) => consent.purpose === 'live_location');
      return live !== undefined && live.currentVersion !== null && !live.upToDate;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }, []);

  /** The share itself: the consent first if it is due, then begin. Never throws. */
  const shareNow = useCallback(
    async (checkConsent: boolean) => {
      if (checkConsent) {
        const due = await consentDue();
        // The driver left the screen while the read ran: no sheet, no location prompt over another screen.
        if (!mounted.current) return;
        if (due) {
          openSheet();
          return;
        }
        // The consent stands, but the phone has not yet been asked for the location: the notice comes first, so the
        // phone's own question is never the first the driver hears of it (08 `live.disclosure`).
        const prompt = await locationPromptDue();
        if (!mounted.current) return;
        if (prompt) {
          openSheet(true);
          return;
        }
      }
      const outcome = await beginLiveSharing(tripId, (reason) => {
        if (mounted.current) setNotice({ kind: 'error', key: STOPPED[reason], params: {} });
      });
      if (outcome.kind !== 'not_shared' || !mounted.current) return;
      // The server needs the consent (withdrawn, or a new text version): ask once, here, before any position is
      // shared (04 §5.1, 05 M38). Nothing is shared and nothing is recorded until the driver agrees.
      if (outcome.reason === 'consent_required' && !askedConsent.current) {
        openSheet();
        return;
      }
      setNotice({ kind: 'error', key: NOT_SHARED[outcome.reason], params: {} });
    },
    [tripId, consentDue, openSheet],
  );

  /** Start trip's second half (04 §5.2), and the driver's tap on « Share my position »: one at a time. */
  const shareLive = useCallback(
    async (checkConsent = true) => {
      sharingNow.current = true;
      setSharingBusy(true);
      try {
        await shareNow(checkConsent);
      } finally {
        sharingNow.current = false;
        if (mounted.current) setSharingBusy(false);
      }
    },
    [shareNow],
  );

  const resume = useCallback(() => {
    // Only a tap starts sharing (04 §5.1): nothing runs while a share, a sheet or a sharing is already there.
    if (sharingNow.current || sheetOpen.current || liveSharingTripId() === tripId) return;
    setNotice(null);
    forgetRefusal(tripId);
    clearLiveStop(tripId);
    askedConsent.current = false;
    void shareLive();
  }, [tripId, shareLive]);

  const acceptConsent = useCallback(
    (version: string) => {
      if (granting.current || !sheetOpen.current) return;
      if (noticeOnly.current) {
        // The consent was recorded before: only the phone's question is left.
        sheetOpen.current = false;
        noticeOnly.current = false;
        setConsent(null);
        void shareLive(false);
        return;
      }
      granting.current = true;
      setConsent({ recording: true });
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), GRANT_LIMIT_MS);
      void (async () => {
        let refusal: AppError | null;
        try {
          const result = await recordConsent(
            getSupabase(),
            'live_location',
            version,
            controller.signal,
          );
          refusal = result.error === null ? null : appError(result.error);
        } catch {
          refusal = UNKNOWN;
        } finally {
          clearTimeout(timer);
          granting.current = false;
        }
        if (!mounted.current) return;
        if (refusal !== null) {
          setConsent({ recording: false, error: refusal });
          return;
        }
        sheetOpen.current = false;
        setConsent(null);
        await shareLive(false);
      })();
    },
    [shareLive],
  );

  const declineConsent = useCallback(() => {
    if (granting.current || !sheetOpen.current) return;
    sheetOpen.current = false;
    setConsent(null);
    // Not now at the notice leaves the consent as it is: the location was not allowed, so nothing is shared.
    const reason = noticeOnly.current ? 'permission_denied' : 'consent_required';
    noticeOnly.current = false;
    setNotice({ kind: 'error', key: NOT_SHARED[reason], params: {} });
  }, []);

  const prepare = useCallback(() => {
    setNotice(null);
    forgetRefusal(tripId);
    // the time limit's stop stays: it is what keeps the offer to share again away (04 §5.2)
    if (live.stopReason !== 'expired') clearLiveStop(tripId);
  }, [tripId, live.stopReason]);

  const send = useCallback(
    async (
      asked: string,
      call: (eventId: string, signal: AbortSignal) => Promise<RpcResult<unknown>>,
      afterOk?: () => Promise<void>,
    ) => {
      prepare();
      let answer: RpcResult<unknown> | null;
      try {
        answer = await run(asked, call, (result) => result.error === null);
      } catch {
        setNotice(noticeOf({ code: 'network', params: {} }));
        return;
      }
      if (answer === null) return;
      if (answer.error !== null) {
        const error = appError(answer.error);
        setNotice(noticeOf(error));
        if (staleTap(error)) onChanged();
        return;
      }
      onChanged();
      await afterOk?.();
    },
    [run, onChanged, prepare],
  );

  /** Absent and Arrived: they wait for the network when there is none (05 §9.1). */
  const keepSending = (tap: Omit<QueuedTap, 'tripId' | 'key'> & { asked: string }) => {
    prepare();
    queueTap({ ...tap, key: `${tripId}:${tap.asked}`, tripId });
  };

  // submit_pickup_code: a wrong code is an answer, not an error (its try is spent), so it is read here, not in send().
  const sendCode = useCallback(
    async (bookingId: string, digits: string) => {
      setNotice(null);
      let answer: Awaited<ReturnType<typeof submitPickupCode>> | null;
      try {
        answer = await run(
          `code:${bookingId}:${digits}`,
          (clientEventId, signal) =>
            submitPickupCode(getSupabase(), { bookingId, code: digits, clientEventId }, signal),
          (result) => result.error === null,
        );
      } catch {
        setNotice(noticeOf({ code: 'network', params: {} }));
        return;
      }
      if (answer === null) return;
      if (answer.error !== null) {
        const closed =
          answer.error.code === 'invalid_state' && answer.error.params['state'] === 'locked';
        if (closed) {
          setCodeLocked((was) => new Set(was).add(bookingId));
          setNotice({ kind: 'error', key: CODE_LOCKED, params: {} });
        } else {
          const error = appError(answer.error);
          setNotice(noticeOf(error));
          if (staleTap(error)) onChanged();
        }
        return;
      }
      if (answer.data.matched) {
        onChanged();
        return;
      }
      setCodeMisses((n) => n + 1);
      if (answer.data.triesLeft === 0) {
        setCodeLocked((was) => new Set(was).add(bookingId));
        setNotice({ kind: 'error', key: CODE_LOCKED, params: {} });
      } else {
        setNotice({ kind: 'error', key: CODE_WRONG, params: { count: answer.data.triesLeft } });
      }
    },
    [run, onChanged],
  );

  const clearCodeNotice = useCallback(
    () =>
      setNotice((n) =>
        n !== null && n.kind === 'error' && (n.key === CODE_WRONG || n.key === CODE_LOCKED)
          ? null
          : n,
      ),
    [],
  );

  return {
    busy: submitting || taps.sending,
    notice:
      notice ??
      taps.refused ??
      taps.waiting ??
      (live.earlyArrival ? { kind: 'early' } : null) ??
      stopped,
    code: (bookingId, digits) => {
      forgetRefusal(tripId);
      withdrawTap(`${tripId}:absent:${bookingId}`);
      void sendCode(bookingId, digits);
    },
    codeMisses,
    codeLocked,
    clearCodeNotice,
    boardWithoutCode: (bookingId) => {
      withdrawTap(`${tripId}:absent:${bookingId}`);
      void send(`boarded:${bookingId}`, (clientEventId, signal) =>
        markBoarded(getSupabase(), { bookingId, clientEventId }, signal),
      );
    },
    sharing: live.sharing,
    // the time limit was just used up: no second window (04 §5.2, the consent text says 2 hours at most)
    canResume: !live.sharing && !sharingBusy && consent === null && live.stopReason !== 'expired',
    resume,
    consent,
    acceptConsent,
    declineConsent,
    start: () => {
      askedConsent.current = false;
      void send('start', (_id, signal) => startTrip(getSupabase(), { tripId }, signal), shareLive);
    },
    here: (bookingId) =>
      void send(`here:${bookingId}`, (clientEventId, signal) =>
        signalAtPickup(getSupabase(), { bookingId, clientEventId }, signal),
      ),
    absent: (bookingId) =>
      keepSending({
        asked: `absent:${bookingId}`,
        send: (clientEventId, signal) =>
          markAbsent(getSupabase(), { bookingId, clientEventId }, signal),
      }),
    arrived: (confirmEarly = false) => {
      // the time of the tap, also for one sent later
      const clientTs = new Date().toISOString();
      keepSending({
        asked: `arrived:${String(confirmEarly)}`,
        wholeTrip: true,
        send: (clientEventId, signal) =>
          reportArrival(
            getSupabase(),
            {
              tripId,
              bookingIds: null,
              clientEventId,
              clientTs,
              ...(confirmEarly ? { confirmEarly: true } : {}),
            },
            signal,
          ),
      });
    },
  };
}
