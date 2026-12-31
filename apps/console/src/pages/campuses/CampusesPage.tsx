// C07 Campuses, list view (design 06 §9.7): every row of admin_list_campuses(), closed ones included, in the
// server's order (sort, then code): code, names, open or closed, trips in the next 7 days, active series, open
// passenger pins, open gates, and whether the area is an outline or a fallback circle. Counts only, never a member or
// a pin (R-8). Each code opens the campus's page; admins also get "Add campus". The server's `require_staff`
// decides who may read.
import { adminListCampuses, type CampusRow } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { buttonVariants } from '../../components/ui/Button';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Plus } from 'lucide-react';
import { StatusBadge } from '../../components/StatusBadge';
import { CELL, HEAD_ROW, TABLE_CARD, TITLE_ROW } from '../look';

const COLUMNS = ['campus', 'code', 'trips', 'series', 'pins', 'gates', 'area', 'state'] as const;

export function CampusesPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const query = useQuery({
    queryKey: ['campuses'],
    queryFn: async ({ signal }) => unwrap(await adminListCampuses(client, signal)),
  });

  let body;
  if (query.data === undefined && query.isError) {
    body = <ErrorMessage code={errorCode(query.error)} reference={reference} />;
  } else if (query.data === undefined) {
    body = <p role="status">{t('console.campuses.loading')}</p>;
  } else if (query.data.length === 0) {
    body = <p>{t('console.campuses.empty')}</p>;
  } else {
    body = <CampusTable campuses={query.data} />;
  }
  return (
    <div className="grid gap-6">
      <div className={TITLE_ROW}>
        <h1 className="text-2xl font-semibold">{t('console.campuses.title')}</h1>
        {staff?.admin === true ? (
          <Link to="/campuses/new" className={buttonVariants()}>
            <Plus aria-hidden="true" className="size-4" />
            {t('console.campuses.add')}
          </Link>
        ) : null}
      </div>
      {/* A failed re-read is said above the list already read (07 §5.11). */}
      {query.isError && query.data !== undefined ? (
        <ErrorMessage code={errorCode(query.error)} reference={reference} />
      ) : null}
      {body}
    </div>
  );
}

const errorCode = (error: Error): string =>
  'code' in error && typeof error.code === 'string' ? error.code : 'unknown';

function CampusTable({ campuses }: { campuses: CampusRow[] }) {
  const { t } = useTranslation();
  return (
    <div className={TABLE_CARD}>
      <table className="w-full border-collapse text-start text-sm">
        <caption className="sr-only">{t('console.campuses.caption')}</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className={`${CELL} text-start`}>
                {t(`console.campuses.col.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {campuses.map((campus) => (
            <tr key={campus.id} className="border-b border-border align-top">
              <td className={CELL}>
                <span className="block font-medium">{campus.short_name}</span>
                <span className="block text-muted-foreground">{campus.name}</span>
              </td>
              <th scope="row" className={`${CELL} text-start font-medium`}>
                <Link
                  to={`/campuses/${campus.id}`}
                  className="inline-flex min-h-12 items-center underline"
                >
                  {campus.code}
                </Link>
              </th>
              <td className={CELL}>{campus.trips_next_7d}</td>
              <td className={CELL}>{campus.active_series}</td>
              <td className={CELL}>{campus.open_pins}</td>
              <td className={CELL}>{campus.active_gates}</td>
              <td className={CELL}>
                {campus.geofence_kind === 'outline'
                  ? t('console.campuses.area.outline')
                  : t('console.campuses.area.fallback')}
              </td>
              <td className={CELL}>
                <StatusBadge
                  tone="neutral"
                  label={campus.active ? t('console.campuses.open') : t('console.campuses.closed')}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
