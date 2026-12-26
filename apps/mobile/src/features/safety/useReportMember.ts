// The report of a member from the chat (05 M62 as amended by S0-127; 03 §4.9 create_report, block_user; B39 part
// 3b): one create_report, with the pair's conversation attached when the reporter ticked it (`includeConversation`,
// 03's "reporter's yes"; the server keeps only the pair's latest thread that is not purged), then, only after a
// filed report and only when "Also block" was ticked, one block_user. One key per report (the server hashes its
// arguments, so a changed category, note or attach choice takes a new key), kept after a failure, so a retry of a
// report that did reach the server returns it (useWrite, 03 §4.5); the block has its own key. A report that was
// filed stays filed whatever the block says. A tap while a send runs sends nothing (null). The note and the ids
// are sent and kept in memory beside their key, never logged; a refusal shows only as `error` or `rate_limited`
// (03 §1.3: ≤ 10 reports a day).
import { blockUser, createReport } from '@cousj/api-client';
import { useCallback, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { forgetFind } from '../find/session';
import { getSupabase } from '../../lib/supabase';
// The write hook and the error shape of the request writes. Read from their own file, not the trip feature's index:
// the index reaches the chat, which reaches this feature, and a cycle of barrels loads half-built modules.
import { appError, useWrite } from '../trip/request-mutations';
import type { ReportSendStatus, ReportSubmission } from './types';

const UNKNOWN: AppError = { code: 'unknown', params: {} };

/** How a send ended: the report is filed (and the block, when asked), or nothing was filed. */
export type ReportOutcome = 'sent' | 'sent_blocked' | 'sent_block_failed' | 'failed';

type Answer = { ok: true } | { ok: false; error: AppError };

/** Where the member files it from: the chat (the default), the person card (`profile`) or a low rating (M48). */
export type ReportFrom = 'chat' | 'profile' | 'rating';

export function useReportMember(source: ReportFrom = 'chat'): {
  status: ReportSendStatus;
  /** With a message id, the report is of that message (05 M42); the block, when ticked, is still of the member. */
  submit: (
    userId: string,
    report: ReportSubmission,
    messageId?: string,
  ) => Promise<ReportOutcome | null>;
  /** Clears a failure, when the sheet is opened again. */
  reset: () => void;
} {
  const reporting = useWrite();
  const blocking = useWrite();
  const [status, setStatus] = useState<ReportSendStatus>('idle');
  // Held across the report and the block, so a tap between the two cannot file a second report.
  const flight = useRef(false);
  const { run: runReport } = reporting;
  const { run: runBlock } = blocking;

  const send = useCallback(
    async (
      userId: string,
      report: ReportSubmission,
      messageId?: string,
    ): Promise<ReportOutcome | null> => {
      setStatus('sending');
      const filed = await runReport(
        JSON.stringify([
          userId,
          messageId ?? null,
          report.category,
          report.note,
          report.includeConversation,
        ]),
        async (clientRequestId, signal): Promise<Answer> => {
          try {
            const result = await createReport(
              getSupabase(),
              {
                targetKind: messageId === undefined ? 'member' : 'message',
                targetId: messageId ?? userId,
                category: report.category,
                source,
                note: report.note ?? undefined,
                includeConversation: report.includeConversation,
                clientRequestId,
              },
              signal,
            );
            return result.error === null
              ? { ok: true }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      );
      // Null: the screen has gone (a tap during a send is turned away in `submit`, which owns the status).
      if (filed === null) return null;
      if (!filed.ok) {
        setStatus(filed.error.code === 'rate_limited' ? 'rate_limited' : 'error');
        return 'failed';
      }
      if (!report.alsoBlock) {
        setStatus('idle');
        return 'sent';
      }
      const blocked = await runBlock(
        userId,
        async (clientRequestId, signal): Promise<Answer> => {
          try {
            const result = await blockUser(getSupabase(), { userId, clientRequestId }, signal);
            return result.error === null
              ? { ok: true }
              : { ok: false, error: appError(result.error) };
          } catch {
            return { ok: false, error: UNKNOWN };
          }
        },
        (answer) => answer.ok,
      );
      // A blocked driver's cached search row must not open again (05 P8).
      if (blocked?.ok === true) forgetFind();
      setStatus('idle');
      // Null: the screen went while the block ran; nothing is shown, and the block may have landed.
      if (blocked === null) return null;
      return blocked.ok ? 'sent_blocked' : 'sent_block_failed';
    },
    [source, runReport, runBlock],
  );

  const submit = useCallback(
    async (
      userId: string,
      report: ReportSubmission,
      messageId?: string,
    ): Promise<ReportOutcome | null> => {
      if (flight.current) return null;
      flight.current = true;
      try {
        return await send(userId, report, messageId);
      } finally {
        flight.current = false;
      }
    },
    [send],
  );

  const reset = useCallback(() => setStatus('idle'), []);
  return { status, submit, reset };
}
