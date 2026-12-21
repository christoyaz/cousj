// What the Decide controls and the ban control share (design 06 §9.3): the call limit, the failure that carries a
// server code, and the counts of what a step does.
import { useTranslation } from 'react-i18next';

// Long enough for a slow link, short enough that a stuck call frees the dialog; the request id makes a retry safe.
export const CALL_LIMIT_MS = 20_000;

export class CallFailed extends Error {}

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
