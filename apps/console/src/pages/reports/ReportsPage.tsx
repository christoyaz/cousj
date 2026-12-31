// C03 Reports, the queue (design 06 §9.3), read only: the filters, the columns and the paging of one report list.
// The filters live in the address (`?status=…&category=…`), so a link from the Overview opens the right list and
// a value that is not a choice of this page is ignored. The Take, Release and decision buttons come with the
// parts that own their RPCs. Who may see the page is the router's guard (06 §4.2); the server checks the role again.
import {
  adminListReports,
  REPORT_CATEGORIES,
  REPORT_SOURCES,
  REPORT_STATUSES,
  type ReportFilter,
  type ReportListRow,
} from '@cousj/api-client';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { DateTime } from '../../components/DateTime';
import { StatusBadge } from '../../components/StatusBadge';
import { UserChip } from '../../components/UserChip';
import { SELECT } from '../look';
import { REPORT_STATUS_ICON, REPORT_STATUS_TONE } from './labels';
import { Reporter } from './Reporter';

// The browser's own arrow is replaced by the drawn chevron, so the select leaves room for it.
const FILTER = `${SELECT} w-full min-w-0 appearance-none pe-8`;

/** The address's value when it is one of the page's choices, else undefined (an unknown value is ignored). */
function choice<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

function filterOf(params: URLSearchParams): ReportFilter {
  const status = choice(params.get('status'), REPORT_STATUSES);
  const escalated = choice(params.get('escalated'), ['yes', 'no', 'any'] as const);
  const category = choice(params.get('category'), REPORT_CATEGORIES);
  const source = choice(params.get('source'), REPORT_SOURCES);
  const assigned = choice(params.get('assigned'), ['me', 'unassigned', 'any'] as const);
  return {
    ...(status === undefined ? {} : { status: [status] }),
    ...(escalated === undefined ? {} : { escalated }),
    ...(category === undefined ? {} : { category }),
    ...(source === undefined ? {} : { source }),
    ...(assigned === undefined ? {} : { assigned }),
  };
}

export function ReportsPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [params, setParams] = useSearchParams();
  const [now, setNow] = useState(() => new Date());
  const filter = filterOf(params);

  function select(
    name: string,
    label: string,
    anyLabel: string,
    options: readonly [string, string][],
  ) {
    const id = `reports-filter-${name}`;
    return (
      <div className="grid min-w-0 max-w-full grid-cols-1 gap-1">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <div className="relative grid min-w-0 grid-cols-1">
          <select
            id={id}
            className={FILTER}
            value={params.get(name) ?? ''}
            onChange={(event) => {
              setParams((current) => {
                const next = new URLSearchParams(current);
                if (event.target.value === '') next.delete(name);
                else next.set(name, event.target.value);
                return next;
              });
            }}
          >
            <option value="">{anyLabel}</option>
            {options.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute end-2 top-1/2 size-4 -translate-y-1/2"
          />
        </div>
      </div>
    );
  }

  const columns: DataTableColumn<ReportListRow>[] = [
    {
      id: 'filed',
      header: t('console.reports.col.filed'),
      cell: (r) => <DateTime at={r.createdAt} now={now} />,
    },
    {
      id: 'category',
      header: t('console.reports.col.category'),
      cell: (r) => (
        <Link
          to={`/reports/${encodeURIComponent(r.id)}`}
          className="inline-flex min-h-12 items-center text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {t(`console.reports.category.${r.category}`)}
        </Link>
      ),
    },
    {
      id: 'source',
      header: t('console.reports.col.source'),
      cell: (r) => t(`console.reports.source.${r.source}`),
    },
    {
      id: 'target',
      header: t('console.reports.col.target'),
      cell: (r) => <UserChip member={r.target} />,
    },
    {
      id: 'reporter',
      header: t('console.reports.col.reporter'),
      cell: (r) => <Reporter report={r} />,
    },
    {
      id: 'open',
      header: t('console.reports.col.openOnTarget'),
      align: 'end',
      cell: (r) => String(r.openOnTarget),
    },
    {
      id: 'assignee',
      header: t('console.reports.col.assignee'),
      cell: (r) =>
        r.assignedTo === null ? (
          <span className="text-muted-foreground">{t('console.reports.unassigned')}</span>
        ) : (
          <UserChip member={r.assignedTo} />
        ),
    },
    {
      id: 'status',
      header: t('console.reports.col.status'),
      cell: (r) => (
        <StatusBadge
          tone={REPORT_STATUS_TONE[r.status]}
          icon={REPORT_STATUS_ICON[r.status]}
          label={t(`console.reports.status.${r.status}`)}
        />
      ),
    },
  ];

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t('console.reports.title')}</h1>
      <form
        className="flex flex-wrap items-end gap-3 rounded-lg bg-card p-4 shadow-card xl:grid xl:grid-cols-[124fr_156fr_279fr_167fr_136fr]"
        aria-label={t('console.reports.filters')}
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        {select(
          'status',
          t('console.reports.filter.status'),
          t('console.reports.filter.statusActive'),
          REPORT_STATUSES.map((s) => [s, t(`console.reports.status.${s}`)]),
        )}
        {select(
          'escalated',
          t('console.reports.filter.escalated'),
          t('console.reports.filter.any'),
          [
            ['yes', t('console.reports.filter.escalatedYes')],
            ['no', t('console.reports.filter.escalatedNo')],
          ],
        )}
        {select(
          'category',
          t('console.reports.filter.category'),
          t('console.reports.filter.anyCategory'),
          REPORT_CATEGORIES.map((c) => [c, t(`console.reports.category.${c}`)]),
        )}
        {select(
          'source',
          t('console.reports.filter.source'),
          t('console.reports.filter.anySource'),
          REPORT_SOURCES.map((s) => [s, t(`console.reports.source.${s}`)]),
        )}
        {select(
          'assigned',
          t('console.reports.filter.assigned'),
          t('console.reports.filter.anyone'),
          [
            ['me', t('console.reports.filter.me')],
            ['unassigned', t('console.reports.unassigned')],
          ],
        )}
      </form>
      <DataTable
        caption={t('console.reports.title')}
        queryKey={['reports', 'list', filter]}
        columns={columns}
        rowKey={(r) => r.id}
        emptyText={t('console.reports.empty')}
        fetchPage={async ({ cursor, limit, signal }) => {
          const result = await adminListReports(client, { filter, cursor, limit }, signal);
          setNow(new Date()); // the ages count from this load, also after a refetch on focus
          const page = unwrap(result);
          return { rows: page.rows, nextCursor: page.nextCursor };
        }}
      />
    </div>
  );
}
