// C02 Overview (design 06 §9.2, S0-135): what needs attention now. A "Needs you" list, one row per non-zero
// queue item, overdue first (red text and a red disc), then reports, then contests; each row says how many and
// links to its list with the matching filter. Then "Campuses this week" as a table (a campus with 0 stays
// listed). The campus filter (AC-19) lives in this component's state, never in the address (R-5). The counts
// come from admin_overview() and refetch every 60 s while the tab is visible (§8.4). The router's guard decides
// who may open the page, and the server decides again (a moderator or an admin with MFA).
import { adminOverview, type AdminOverview } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CircleAlert, Flag, Scale, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { isRefusal, unwrap } from '../../api/read-failure';
import { CampusFilter } from '../../components/CampusFilter';
import { DateTime } from '../../components/DateTime';
import { ErrorMessage } from '../../components/ErrorMessage';

const POLL_MS = 60_000;
// The row's link is stretched over the whole row, so a click anywhere on it opens the list.
const ROW_LINK =
  'font-semibold underline-offset-2 after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

/** The disc at the start of a row: what the row is about, and red when it is late. */
function disc(row: NeedsRow): { Icon: LucideIcon; tint: string } {
  if (row.overdue) {
    return { Icon: CircleAlert, tint: 'bg-error-container text-on-error-container' };
  }
  const Icon = row.to.startsWith('/contests') ? Scale : Flag;
  return { Icon, tint: 'bg-secondary text-secondary-foreground' };
}

interface NeedsRow {
  key: string;
  count: number;
  overdue: boolean;
  to: string;
}

/** The non-zero queue items, overdue first, then reports, then contests (06 §9.2). */
export function needsRows(overview: AdminOverview): NeedsRow[] {
  const { reports, contests } = overview;
  const rows: NeedsRow[] = [
    { key: 'reportsOverdue', count: reports.overdue, overdue: true, to: '/reports?status=open' },
    { key: 'contestsOverdue', count: contests.overdue, overdue: true, to: '/contests' },
    {
      key: 'reportsUnassigned',
      count: reports.open_unassigned,
      overdue: false,
      to: '/reports?status=open&assigned=unassigned',
    },
    {
      key: 'reportsMine',
      count: reports.assigned_to_me,
      overdue: false,
      to: '/reports?assigned=me',
    },
    {
      key: 'reportsEscalated',
      count: reports.escalated,
      overdue: false,
      to: '/reports?escalated=yes',
    },
    { key: 'contestsOpen', count: contests.open, overdue: false, to: '/contests' },
  ];
  return rows.filter((row) => row.count > 0);
}

export function OverviewPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [campusId, setCampusId] = useState<string | null>(null);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));

  const read = (campus: string | null, enabled: boolean) => ({
    queryKey: ['overview', campus],
    enabled,
    refetchInterval: (query: { state: { error: Error | null } }) =>
      isRefusal(query.state.error) ? false : POLL_MS,
    refetchIntervalInBackground: false,
    queryFn: async ({ signal }: { signal: AbortSignal }) =>
      unwrap(await adminOverview(client, campus, signal)),
  });
  // The all-campuses read always runs: it is the list of campuses the filter offers (a filtered answer lists one).
  const all = useQuery(read(null, true));
  const one = useQuery(read(campusId, campusId !== null));
  const query = campusId === null ? all : one;
  const overview = query.data;

  const campusOptions = (all.data?.campuses ?? []).map((campus, index) => ({
    id: campus.campus_id,
    shortName: campus.short_name,
    active: true,
    sort: index,
  }));

  // A failed re-read is said. What was read before stays under it, unless the caller was refused.
  const failed = query.isError ? (
    <ErrorMessage
      code={
        'code' in query.error && typeof query.error.code === 'string' ? query.error.code : 'unknown'
      }
      reference={reference}
    />
  ) : null;
  let body;
  if (overview !== undefined) {
    body = (
      <>
        {failed}
        <Counts overview={overview} now={new Date(query.dataUpdatedAt)} />
      </>
    );
  } else {
    body = failed ?? <p role="status">{t('console.overview.loading')}</p>;
  }

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{t('console.overview.title')}</h1>
        <CampusFilter campuses={campusOptions} value={campusId} onChange={setCampusId} />
      </div>
      {body}
    </div>
  );
}

function Counts({ overview, now }: { overview: AdminOverview; now: Date }) {
  const { t } = useTranslation();
  const rows = needsRows(overview);
  return (
    <>
      <section className="grid gap-2">
        <h2 id="overview-needs" className="text-lg font-semibold">
          {t('console.overview.needs.title')}
        </h2>
        {rows.length === 0 ? (
          <p>{t('console.overview.needs.empty')}</p>
        ) : (
          <div className="rounded-lg bg-card shadow-card">
            <ul aria-labelledby="overview-needs" className="divide-y divide-border">
              {rows.map((row) => {
                const { Icon, tint } = disc(row);
                return (
                  <li key={row.key} className="relative flex min-h-16 items-center gap-4 px-4 py-2">
                    <span
                      aria-hidden="true"
                      className={`flex size-10 shrink-0 items-center justify-center rounded-full ${tint}`}
                    >
                      <Icon aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <Link
                        to={row.to}
                        className={`${ROW_LINK} ${row.overdue ? 'text-destructive' : 'text-foreground'}`}
                      >
                        {t(`console.overview.needs.${row.key}`, { count: row.count })}
                      </Link>
                    </span>
                    <span
                      aria-hidden="true"
                      className="flex shrink-0 items-center gap-1 text-sm font-semibold text-primary"
                    >
                      <span aria-hidden="true">{t('console.overview.needs.go')}</span>
                      <ArrowRight className="size-4" />
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {overview.reports.oldest_open_at === null ? null : (
          <p className="text-muted-foreground">
            {t('console.overview.needs.oldest')}{' '}
            <DateTime at={overview.reports.oldest_open_at} now={now} />
          </p>
        )}
      </section>
      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">{t('console.overview.campuses.title')}</h2>
        {overview.campuses.length === 0 ? (
          <p>{t('console.overview.campuses.empty')}</p>
        ) : (
          <div
            role="region"
            aria-label={t('console.overview.campuses.title')}
            tabIndex={0}
            className="overflow-x-auto rounded-lg bg-card shadow-card focus-visible:outline-2 focus-visible:outline-ring"
          >
            <table className="w-full border-collapse text-start">
              <caption className="sr-only">{t('console.overview.campuses.caption')}</caption>
              <thead>
                <tr className="border-b border-border bg-page text-xs text-muted-foreground">
                  <th scope="col" className="p-2 text-start">
                    {t('console.overview.campuses.col.campus')}
                  </th>
                  <th scope="col" className="p-2 text-end">
                    {t('console.overview.campuses.col.trips')}
                  </th>
                  <th scope="col" className="p-2 text-end">
                    {t('console.overview.campuses.col.seats')}
                  </th>
                  <th scope="col" className="p-2 text-end">
                    {t('console.overview.campuses.col.pins')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {overview.campuses.map((campus) => (
                  <tr key={campus.campus_id} className="border-b border-border">
                    <td className="p-2">{campus.short_name}</td>
                    <td className="p-2 text-end">{campus.trips_next_7d}</td>
                    <td className="p-2 text-end">{campus.booked_seats}</td>
                    <td className="p-2 text-end">{campus.open_pins}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
