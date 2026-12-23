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
import { forgetRefusal, queueTap } from './tap-queue';
import { noticeOf, unsent, useQueuedNotice, type DayNotice } from './useTripDayActions';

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
  const waiting = useQueuedNotice(tripId, onChanged);
  const conversationId =
    query.status === 'ready'
      ? (query.conversations.find(
          (c) => c.trip.id.toLowerCase() === tripId.toLowerCase() && c.role === 'passenger',
        )?.id ?? null)
      : null;

  const send = useCallback(
    async (
      asked: string,
      call: (eventId: string, signal: AbortSignal) => Promise<RpcResult<unknown>>,
      { changes = true, queued = false } = {},
    ) => {
      setNotice(null);
      forgetRefusal(tripId);
      let answer: RpcResult<unknown> | null;
      let eventId = '';
      const keep = () =>
        queueTap({
          key: `${tripId}:${asked}`,
          tripId,
          send: (signal) => call(eventId, signal),
        });
      try {
        answer = await run(
          asked,
          (id, signal) => {
            eventId = id;
            return call(id, signal);
          },
          (result) => result.error === null,
        );
      } catch {
        if (queued) keep();
        else setNotice(noticeOf({ code: 'network', params: {} }));
        return;
      }
      if (answer === null) return;
      if (answer.error !== null) {
        const error = appError(answer.error);
        if (queued && unsent(error.code)) keep();
        else setNotice(noticeOf(error));
      } else if (changes) onChanged();
    },
    [run, onChanged, tripId],
  );

  return {
    busy: submitting,
    notice: notice ?? waiting,
    conversationId,
    boarded: () =>
      void send('boarded', (clientEventId, signal) =>
        markBoarded(getSupabase(), { bookingId, clientEventId }, signal),
      ),
    driverNoShow: () =>
      void send(
        `driver_no_show:${bookingId}`,
        (clientEventId, signal) =>
          reportDriverNoShow(getSupabase(), { bookingId, clientEventId }, signal),
        { queued: true },
      ),
    arrived: () => {
      // the time of the tap, also for one sent later
      const clientTs = new Date().toISOString();
      void send(
        `arrived:${bookingId}`,
        (clientEventId, signal) =>
          confirmArrival(getSupabase(), { bookingId, clientEventId, clientTs }, signal),
        { queued: true },
      );
    },
    quickReply: (code) => {
      if (conversationId === null) return;
      void send(
        `quick:${code}`,
        (clientMsgId, signal) =>
          sendMessage(getSupabase(), conversationId, { quickReply: code }, clientMsgId, signal),
        { changes: false },
      );
    },
  };
}
