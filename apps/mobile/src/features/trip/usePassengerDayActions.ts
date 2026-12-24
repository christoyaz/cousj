// The booked passenger's trip-day taps as a hook (05 M36 "Passenger actions"; 05 §2: a screen calls hooks, the hooks
// call the api-client): I'm on board, Driver didn't come, I've arrived, and the quick replies, each one write at a
// time under 05 §4.4's 10 s (request-mutations' useWrite) with one event id per tap, kept while the same tap is
// asked again after a failure so a retry that did reach the server returns its first answer (03 §1.4). A success reads
// the trip again. A quick reply is a chat message to the trip's conversation (found in the member's chats; none
// until the booking is accepted, so none to send to before it exists). Nothing here logs an id, a booking or a body.
import {
  confirmArrival,
  markBoarded,
  reportDriverNoShow,
  sendMessage,
  type QuickReplyCode,
  type RpcResult,
} from '@cousj/api-client';
import { useCallback, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
import { useChats } from '../chat';
import { appError, useWrite } from './request-mutations';
import { forgetRefusal, queueTap, withdrawTap, type QueuedTap } from './tap-queue';
import { noticeOf, staleTap, useArrivalTaps, type DayNotice } from './useTripDayActions';

export interface PassengerDayActions {
  busy: boolean;
  notice: DayNotice | null;
  /** The trip's open conversation with the driver; null until it is read, or when there is none. */
  conversationId: string | null;
  boarded: () => void;
  driverNoShow: () => void;
  arrived: () => void;
  quickReply: (code: QuickReplyCode) => void;
}

export function usePassengerDayActions(
  tripId: string,
  bookingId: string,
  onChanged: () => void,
): PassengerDayActions {
  const { submitting, run } = useWrite();
  const { query } = useChats();
  const [notice, setNotice] = useState<DayNotice | null>(null);
  const taps = useArrivalTaps(tripId, onChanged, setNotice);
  const conversationId =
    query.status === 'ready'
      ? (query.conversations.find(
          (c) => c.trip.id.toLowerCase() === tripId.toLowerCase() && c.role === 'passenger',
        )?.id ?? null)
      : null;

  const prepare = useCallback(() => {
    setNotice(null);
    forgetRefusal(tripId);
  }, [tripId]);

  const send = useCallback(
    async (
      asked: string,
      call: (eventId: string, signal: AbortSignal) => Promise<RpcResult<unknown>>,
      changes = true,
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
      } else if (changes) onChanged();
    },
    [run, onChanged, prepare],
  );

  /** Driver didn't come and I've arrived: they wait for the network when there is none (05 §9.1). */
  const keepSending = (asked: string, call: QueuedTap['send'], quiet = false) => {
    prepare();
    queueTap({ key: `${tripId}:${asked}`, tripId, send: call, ...(quiet ? { quiet } : {}) });
  };

  return {
    busy: submitting || taps.sending,
    notice: notice ?? taps.refused ?? taps.waiting,
    conversationId,
    boarded: () => {
      // the driver came after all
      withdrawTap(`${tripId}:driver_no_show:${bookingId}`);
      void send('boarded', (clientEventId, signal) =>
        markBoarded(getSupabase(), { bookingId, clientEventId }, signal),
      );
    },
    driverNoShow: () =>
      keepSending(`driver_no_show:${bookingId}`, (clientEventId, signal) =>
        reportDriverNoShow(getSupabase(), { bookingId, clientEventId }, signal),
      ),
    arrived: () => {
      // the driver came after all: a report that still waits for the network is not sent (03 BK-6, BK-8); one that
      // was sent is not taken back here
      withdrawTap(`${tripId}:driver_no_show:${bookingId}`);
      // the time of the tap, also for one sent later
      const clientTs = new Date().toISOString();
      keepSending(`arrived:${bookingId}`, async (clientEventId, signal) => {
        const answer = await confirmArrival(
          getSupabase(),
          { bookingId, clientEventId, clientTs },
          signal,
        );
        // the trip on screen is out of date: the driver never started it (03 §4.7), so it is read again
        if (
          answer.error !== null &&
          appError(answer.error).params?.['rule'] === 'driver_not_started'
        )
          onChanged();
        return answer;
      });
    },
    quickReply: (code) => {
      if (conversationId === null) return;
      // it waits for the network like the arrival taps (05 M36 States, §9.1), and reads no trip when it is sent
      keepSending(
        `quick:${code}`,
        (clientMsgId, signal) =>
          sendMessage(getSupabase(), conversationId, { quickReply: code }, clientMsgId, signal),
        true,
      );
    },
  };
}
