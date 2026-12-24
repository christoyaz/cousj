// What the Decide controls and the ban control share (design 06 §9.3): the call limit, the failure that carries a
// server code, and the counts of what a step does.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

// Long enough for a slow link, short enough that a stuck call frees the dialog; the request id makes a retry safe.
export const CALL_LIMIT_MS = 20_000;

export class CallFailed extends Error {}

/** After a refusal that says things moved on, or no answer at all: the call may have been recorded. */
function mayHaveChanged(error: unknown): boolean {
  if (!(error instanceof CallFailed)) return true;
  // edge_blocked: a gateway answered in the server's place, so the call may still have gone through.
  // forbidden: a colleague escalated the report, or the member became staff, since the page was read.
  return ['invalid_state', 'forbidden', 'network', 'timeout', 'unknown', 'edge_blocked'].includes(
    error.message,
  );
}

/**
 * Reads the member again wherever one is shown (both pages, their search hits and the previews). A page that is not
 * open reads it on its next visit, so it never shows or acts on the state from before a change.
 */
export async function refreshMember(queryClient: QueryClient): Promise<void> {
  // The member's Audit trail too, but nothing waits for it: a slow trail must not hold a button.
  void queryClient.invalidateQueries({ queryKey: ['audit', 'user'] });
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['sanction'] }),
    queryClient.invalidateQueries({ queryKey: ['user'] }),
  ]);
}

/**
 * After a failed step that may have changed things, the member and the report are read again once its dialog is
 * closed, never under it: a re-read can take the controls away, and with them the message, the text and the request
 * id a retry needs (03 §1.4, 06 §8.4). Until then they are only marked stale, for a page visited later.
 */
export function useReadAfterFailure() {
  const queryClient = useQueryClient();
  const owed = useRef(false);
  const report = () => queryClient.invalidateQueries({ queryKey: ['report'] });
  return {
    failed: (error: unknown) => {
      if (!mayHaveChanged(error)) return;
      owed.current = true;
      for (const key of ['user', 'sanction', 'report', 'audit'])
        void queryClient.invalidateQueries({ queryKey: [key], refetchType: 'none' });
    },
    /** A retry went through, and its success read everything again: nothing is owed. */
    succeeded: () => {
      owed.current = false;
    },
    closed: () => {
      if (!owed.current) return;
      owed.current = false;
      void refreshMember(queryClient);
      void report();
    },
  };
}

export interface DecideMember {
  userId: string;
  displayName: string;
  accountStatus: string;
  /** The moderation action that stands against the member now (06 §10), or null. */
  activeActionId: string | null;
  /** The member holds a staff role: warn and suspend are then an admin's alone (06 §5.3). Absent means not staff. */
  staffTarget?: boolean;
}

/** What a step does: the counts of a suspension (or the line for a warning) and the reports it closes. */
export function Impact({
  suspension,
  counts,
  reports,
}: {
  suspension: boolean;
  counts: {
    trips_cancelled: number;
    bookings_cancelled: number;
    passengers_affected?: number;
    series_affected?: number;
  };
  reports: number;
}) {
  const { t } = useTranslation();
  return (
    <ul className="grid gap-1">
      {suspension ? (
        <>
          <li>{t('console.sanctions.impact.trips', { count: counts.trips_cancelled })}</li>
          <li>{t('console.sanctions.impact.bookings', { count: counts.bookings_cancelled })}</li>
          {counts.passengers_affected === undefined ? null : (
            <li>
              {t('console.sanctions.impact.passengers', { count: counts.passengers_affected })}
            </li>
          )}
          {counts.series_affected === undefined ? null : (
            <li>{t('console.sanctions.impact.series', { count: counts.series_affected })}</li>
          )}
        </>
      ) : (
        <li>{t('console.sanctions.impact.warn')}</li>
      )}
      {reports > 0 ? <li>{t('console.sanctions.impact.reports', { count: reports })}</li> : null}
    </ul>
  );
}
