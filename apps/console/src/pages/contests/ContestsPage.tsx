// C04 Contests (design 06 §9.4): the queue of contested marks, oldest first, filtered by subject, status (open
// by default) and decision. A row opens /contests/:id. The money-held filter and column come with X6's wallet.
// The page reads through the console's one client; the router's guard (B19) decides who may open it, and the
// server decides again (a moderator or an admin with MFA).
import { adminListDisputes, type DisputeFilter, type DisputeRow } from '@cousj/api-client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure } from '../../api/read-failure';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { DateTime } from '../../components/DateTime';
import { StatusBadge, type StatusTone } from '../../components/StatusBadge';
import { UserChip } from '../../components/UserChip';
import { contestLabel } from './labels';
import { SELECT } from '../look';

const SUBJECTS = [
  'passenger_no_show',
  'driver_no_show',
  'conflicting_no_show',
  'interrupted_trip',
  'late_arrival',
] as const;
const STATUSES = ['open', 'decided', 'withdrawn'] as const;
const DECISIONS = ['void', 'uphold', 'passenger_absent', 'driver_absent', 'both_void'] as const;

const TONES: Record<string, StatusTone> = {
  open: 'info',
  decided: 'success',
  withdrawn: 'neutral',
};

function Filter({
  label,
  value,
  onChange,
  anyLabel,
  options,
  optionLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  anyLabel: string;
  options: readonly string[];
  optionLabel: (value: string) => string;
}) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <select
        className={SELECT}
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        <option value="all">{anyLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {optionLabel(option)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ContestsPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [now, setNow] = useState(() => new Date());
  const [subject, setSubject] = useState('all');
  const [status, setStatus] = useState('open');
  const [decision, setDecision] = useState('all');
  const filter: DisputeFilter = {
    status: status === 'all' ? null : (status as DisputeFilter['status']),
    ...(subject === 'all' ? {} : { subject }),
    ...(decision === 'all' ? {} : { decision }),
  };

  const columns: DataTableColumn<DisputeRow>[] = [
    {
      id: 'opened',
      header: t('console.contests.column.opened'),
      cell: (row) => <DateTime at={row.opened_at} now={now} />,
    },
    {
      id: 'subject',
      header: t('console.contests.column.subject'),
      cell: (row) => (
        <Link
          to={`/contests/${encodeURIComponent(row.id)}`}
          className="inline-flex min-h-12 items-center rounded-md text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {contestLabel(t, 'subject', row.subject)}
        </Link>
      ),
    },
    {
      id: 'contester',
      header: t('console.contests.column.contester'),
      cell: (row) => <UserChip member={chip(row.contester)} />,
    },
    {
      id: 'otherParty',
      header: t('console.contests.column.otherParty'),
      // A trip-level late-arrival contest has no other party (against_user_id is null by design), which is not a
      // deleted member.
      cell: (row) =>
        row.subject === 'late_arrival' && row.other_party === null ? (
          <span className="text-muted-foreground">{t('console.contests.noOtherParty')}</span>
        ) : (
          <UserChip member={chip(row.other_party)} />
        ),
    },
    {
      id: 'trip',
      header: t('console.contests.column.trip'),
      cell: (row) => <DateTime at={row.trip_date} />,
    },
    {
      id: 'status',
      header: t('console.contests.column.status'),
      cell: (row) => (
        <span className="inline-flex flex-wrap gap-2">
          <StatusBadge
            tone={TONES[row.status] ?? 'neutral'}
            label={contestLabel(t, 'status', row.status)}
          />
          {row.overdue ? (
            <StatusBadge tone="warning" label={t('console.contests.overdue')} />
          ) : null}
        </span>
      ),
    },
    {
      id: 'decision',
      header: t('console.contests.column.decision'),
      cell: (row) => (row.decision === null ? '' : contestLabel(t, 'decision', row.decision)),
    },
  ];

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-semibold">{t('console.contests.title')}</h1>
        <div className="flex flex-wrap gap-4">
          <Filter
            label={t('console.contests.filter.subject')}
            value={subject}
            onChange={setSubject}
            anyLabel={t('console.contests.subject.any')}
            options={SUBJECTS}
            optionLabel={(value) => contestLabel(t, 'subject', value)}
          />
          <Filter
            label={t('console.contests.filter.status')}
            value={status}
            onChange={setStatus}
            anyLabel={t('console.contests.status.all')}
            options={STATUSES}
            optionLabel={(value) => contestLabel(t, 'status', value)}
          />
          <Filter
            label={t('console.contests.filter.decision')}
            value={decision}
            onChange={setDecision}
            anyLabel={t('console.contests.decision.any')}
            options={DECISIONS}
            optionLabel={(value) => contestLabel(t, 'decision', value)}
          />
        </div>
      </div>
      <DataTable
        refetchInterval={60_000}
        caption={t('console.contests.caption')}
        queryKey={['contests', status, subject, decision]}
        columns={columns}
        rowKey={(row) => row.id}
        emptyText={t('console.contests.empty')}
        fetchPage={async ({ cursor, limit, signal }) => {
          const result = await adminListDisputes(client, { filter, cursor, limit }, signal);
          setNow(new Date()); // the ages count from this load, also after a refetch on focus
          if (result.error !== null) throw new ReadFailure(result.error.code);
          return { rows: result.data.rows, nextCursor: result.data.nextCursor };
        }}
      />
    </div>
  );
}

function chip(member: DisputeRow['contester']) {
  return member === null ? null : { id: member.id, displayName: member.display_name };
}
