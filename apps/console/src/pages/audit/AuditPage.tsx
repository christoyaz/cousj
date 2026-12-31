// C11 Audit log (design 06 §9.11): the trail, newest first, through admin_list_audit (an admin with MFA; the server
// decides). Filters by Beirut date, staff member, action type and entity apply on submit, since the server audits
// every read; for the same reason a focus never reads again. The filters stay in this page's state, never in the
// address (R-5). A row opens a sheet with the full reason and the diff as escaped text (R-6). A withheld row (the
// reader is a party, R-11) names nobody.
import {
  adminListAudit,
  adminListStaff,
  type AuditFilter,
  type AuditListRow,
} from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DataTable, type DataTableColumn } from '../../components/DataTable';
import { RULES_GROUPS } from '../settings/groups';
import { DateTime } from '../../components/DateTime';
import { DetailSheet } from '../../components/DetailSheet';
import { UserChip } from '../../components/UserChip';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { CARD } from '../look';

const ACTIONS = [
  'account',
  'audit',
  'block',
  'booking',
  'calendar',
  'campus',
  'consent',
  'console',
  'dispute',
  'export',
  'moderation',
  'place',
  'report',
  'role',
  'search_flag',
  'settings',
  'trip',
  'user',
] as const;
const ENTITIES = [
  'audit_log',
  'booking',
  'campus',
  'consent',
  'data_export',
  'dispute',
  'holiday',
  'place',
  'report',
  'search',
  'search_flag',
  'setting',
  'trip',
  'trip_series',
  'user',
] as const;

const SELECT =
  'min-h-12 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring';
const DAY_MS = 86_400_000;
const EMPTY = { from: '', to: '', actor: '', action: '', entity: '', entityId: '' };

type Fields = typeof EMPTY;
type Problem = 'order' | 'tooLong' | 'entityId';

let reads = 0;
const nextRead = () => ++reads;

const beirutToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());

/** What the server would refuse, said before a call. */
function problemOf({ from, to, entityId }: Fields): Problem | null {
  if (from !== '') {
    // Without a last date the server reads up to today in Beirut.
    const days = (Date.parse(to === '' ? beirutToday() : to) - Date.parse(from)) / DAY_MS;
    if (days < 0) return 'order';
    if (days > 365) return 'tooLong';
  }
  return entityId !== '' && !/^[A-Za-z0-9_.-]{1,64}$/.test(entityId) ? 'entityId' : null;
}

function filterOf({ from, to, actor, action, entity, entityId }: Fields): AuditFilter {
  return {
    ...(from === '' ? {} : { from }),
    ...(to === '' ? {} : { to }),
    ...(actor === '' ? {} : { actor_id: actor }),
    ...(action === '' ? {} : { action }),
    ...(entity === '' ? {} : { entity }),
    ...(entityId === '' ? {} : { entity_id: entityId }),
  };
}

/** The console page that shows an entry's entity, when there is one. */
function pageOf({ entity, entityId }: AuditListRow): string | null {
  const id = encodeURIComponent(entityId);
  if (entity === 'report') return `/reports/${id}`;
  if (entity === 'user') return `/users/${id}`;
  if (entity === 'dispute') return `/contests/${id}`;
  // The rules keys are on their own page (06 §9.11).
  if (entity === 'setting')
    return RULES_GROUPS.includes(entityId.split('.')[0] ?? '') ? '/rules' : '/settings';
  if (entity === 'campus') return `/campuses/${id}`;
  return null;
}

export function AuditPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [fields, setFields] = useState<Fields>(EMPTY);
  // Each Apply is a new read, even with the same filters; the number is never used again, since the cache outlives
  // the page.
  const [{ filter, applied }, setRead] = useState<{ filter: AuditFilter; applied: number }>(() => ({
    filter: {},
    applied: nextRead(),
  }));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [open, setOpen] = useState<AuditListRow | null>(null);
  // Only fills the staff filter: without it the page still reads the log.
  const staff = useQuery({
    queryKey: ['audit', 'staff'],
    queryFn: async ({ signal }) => unwrap(await adminListStaff(client, signal)),
  });

  const set = (name: keyof Fields) => (event: { target: { value: string } }) => {
    const { value } = event.target;
    setFields((current) => ({ ...current, [name]: value }));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = { ...fields, entityId: fields.entityId.trim() };
    const found = problemOf(next);
    setProblem(found);
    if (found === null) {
      setRead({ filter: filterOf(next), applied: nextRead() });
    }
  };

  const actionName = (action: string) =>
    t(`console.audit.action.${action}`, { defaultValue: action });
  const actorOf = (row: AuditListRow) => {
    switch (row.actor.kind) {
      case 'withheld':
        return t('console.auditLog.withheld');
      case 'system':
        return row.action === 'role.bootstrap'
          ? t('console.auditLog.deployment')
          : t('console.audit.system');
      case 'deleted':
        return <UserChip member={null} />;
      case 'member':
        return <UserChip member={{ id: row.actor.id, displayName: row.actor.displayName }} />;
    }
  };
  const entityName = (row: AuditListRow) =>
    t(`console.auditLog.entity.${row.entity}`, { defaultValue: row.entity });

  const columns: DataTableColumn<AuditListRow>[] = [
    {
      id: 'time',
      header: t('console.auditLog.column.time'),
      cell: (row) => <DateTime at={row.at} />,
    },
    { id: 'actor', header: t('console.auditLog.column.actor'), cell: actorOf },
    {
      id: 'action',
      header: t('console.auditLog.column.action'),
      cell: (row) => actionName(row.action),
    },
    {
      id: 'entity',
      header: t('console.auditLog.column.entity'),
      cell: (row) => (
        <span className="grid">
          <span>{entityName(row)}</span>
          <span className="break-all text-muted-foreground">{row.entityId}</span>
        </span>
      ),
    },
    {
      id: 'reason',
      header: t('console.auditLog.column.reason'),
      cell: (row) => <span className="line-clamp-2 max-w-xs">{row.reason}</span>,
    },
    {
      id: 'details',
      header: t('console.auditLog.column.details'),
      cell: (row) => (
        <Button
          variant="outline"
          aria-label={t('console.auditLog.detail.button', { action: actionName(row.action) })}
          onClick={() => {
            setOpen(row);
          }}
        >
          {t('console.auditLog.column.details')}
        </Button>
      ),
    },
  ];

  const select = (
    name: 'actor' | 'action' | 'entity',
    any: string,
    options: readonly { value: string; label: string }[],
  ) => (
    <label className="grid gap-1 text-sm font-medium">
      {t(`console.auditLog.filter.${name}`)}
      <select className={SELECT} value={fields[name]} onChange={set(name)}>
        <option value="">{any}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
  const input = (name: 'from' | 'to' | 'entityId', type: 'date' | 'text') => (
    <label className="grid gap-1 text-sm font-medium">
      {t(`console.auditLog.filter.${name}`)}
      <Input type={type} value={fields[name]} autoComplete="off" onChange={set(name)} />
    </label>
  );

  const link = open === null ? null : pageOf(open);
  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t('console.auditLog.title')}</h1>
      <p className="text-muted-foreground">{t('console.auditLog.hint')}</p>
      <form
        aria-label={t('console.auditLog.filter.title')}
        className={`flex flex-wrap items-end gap-3 ${CARD}`}
        noValidate
        onSubmit={submit}
      >
        {input('from', 'date')}
        {input('to', 'date')}
        {select(
          'actor',
          t('console.auditLog.filter.anyone'),
          (staff.data ?? []).map((member) => ({
            value: member.user_id,
            label: member.display_name,
          })),
        )}
        {select(
          'action',
          t('console.auditLog.action.any'),
          ACTIONS.map((name) => ({
            value: `${name}.`,
            label: t(`console.auditLog.action.${name}`),
          })),
        )}
        {select(
          'entity',
          t('console.auditLog.entity.any'),
          ENTITIES.map((name) => ({ value: name, label: t(`console.auditLog.entity.${name}`) })),
        )}
        {input('entityId', 'text')}
        <Button type="submit">{t('console.auditLog.filter.apply')}</Button>
      </form>
      {problem === null ? null : <p role="alert">{t(`console.auditLog.invalid.${problem}`)}</p>}
      <DataTable
        caption={t('console.auditLog.title')}
        queryKey={['audit', 'list', filter, applied]}
        columns={columns}
        rowKey={(row) => String(row.id)}
        emptyText={t('console.auditLog.empty')}
        autoRefetch={false}
        fetchPage={async ({ cursor, limit, signal }) => {
          const page = unwrap(
            await adminListAudit(
              client,
              {
                filter,
                cursor: cursor === null ? null : (JSON.parse(cursor) as { at: string; id: number }),
                limit,
              },
              signal,
            ),
          );
          return {
            rows: page.rows,
            nextCursor: page.nextCursor === null ? null : JSON.stringify(page.nextCursor),
          };
        }}
      />
      <DetailSheet
        open={open !== null}
        onOpenChange={(next) => {
          if (!next) setOpen(null);
        }}
        title={t('console.auditLog.detail.title')}
      >
        {open === null ? null : (
          <div className="grid gap-3">
            <p className="font-medium">{actionName(open.action)}</p>
            <p>{actorOf(open)}</p>
            <DateTime at={open.at} />
            <p className="break-all">
              {entityName(open)} {open.entityId}
            </p>
            {open.actor.kind === 'withheld' ? (
              <p>{t('console.auditLog.detail.withheld')}</p>
            ) : (
              <>
                <h3 className="font-semibold">{t('console.auditLog.detail.reason')}</h3>
                <p className="whitespace-pre-wrap">
                  {open.reason ?? t('console.auditLog.detail.noReason')}
                </p>
                <h3 className="font-semibold">{t('console.auditLog.detail.diff')}</h3>
                <pre className="overflow-x-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap break-all">
                  {JSON.stringify(open.diff, null, 2)}
                </pre>
              </>
            )}
            {link === null ? null : (
              <Link
                to={link}
                className="inline-flex min-h-12 items-center rounded-md text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {t('console.auditLog.detail.open')}
              </Link>
            )}
          </div>
        )}
      </DetailSheet>
    </div>
  );
}
