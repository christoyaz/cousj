// The member detail's history (design 06 §9.5): the Sanctions block (the member's moderation rows, newest first, with
// the reason and the moderator the server chose to send) and the lists of report links under the Reports counts. The
// server already left out what the caller may not read: a null reason and a null moderator read "not shown", and a
// report the caller is a party to is simply not in the list. Report links go to /reports/:id, which the server
// guards again. Never shown: the report's note or evidence, the people in it, or the decision's message to the member.
import type { UserDetail } from '@cousj/api-client';
import type { TFunction } from 'i18next';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { DateTime } from '../../components/DateTime';
import { StatusBadge, type StatusTone } from '../../components/StatusBadge';
import { UserChip } from '../../components/UserChip';
import { REPORT_STATUS_ICON, REPORT_STATUS_TONE } from '../reports/labels';
import { categoryName, stepLabel } from '../sanctions/labels';
import { Block, Row } from './blocks';

// The server sends at most 20 report links each way and 50 rows; a full list says it is the newest.
const SANCTION_ROWS = 50;

type Sanction = UserDetail['sanctions'][number];
type ReportLink = UserDetail['reports']['received_recent'][number];

/** "suspend" with its length is the step "suspend_7d"; the other actions are their own step. */
function sanctionStep(row: Sanction): string {
  return row.action === 'suspend' && row.suspend_days !== null
    ? `suspend_${String(row.suspend_days)}d`
    : row.action;
}

export function SanctionsBlock({ rows }: { rows: UserDetail['sanctions'] }) {
  const { t } = useTranslation();
  return (
    <Block title={t('console.users.block.sanctions')}>
      {rows.length === 0 ? (
        <p>{t('console.users.sanctions.none')}</p>
      ) : (
        <ol className="grid gap-3">
          {rows.map((row) => (
            <SanctionRow key={row.id} row={row} />
          ))}
        </ol>
      )}
      {rows.length >= SANCTION_ROWS ? (
        <p className="text-muted-foreground">
          {t('console.users.sanctions.newest', { count: SANCTION_ROWS })}
        </p>
      ) : null}
    </Block>
  );
}

function SanctionRow({ row }: { row: Sanction }) {
  const { t } = useTranslation();
  const category = categoryName(t, row.reason_code);
  return (
    <li className="grid gap-1 rounded-md border border-border p-3">
      <h3 className="font-medium">{stepLabel(t, sanctionStep(row))}</h3>
      <p className="flex flex-wrap items-center gap-x-2">
        <DateTime at={row.starts_at} />
        {row.ends_at === null ? null : (
          <>
            <span>{t('console.users.row.until')}</span>
            <DateTime at={row.ends_at} />
          </>
        )}
        {row.lifted ? (
          <StatusBadge tone="neutral" label={t('console.users.sanctions.lifted')} />
        ) : null}
      </p>
      {row.reason === null ? (
        <p className="text-muted-foreground">{t('console.users.sanctions.hidden')}</p>
      ) : (
        <>
          <Row label={t('console.users.sanctions.reason')}>{row.reason}</Row>
          {category === null ? null : (
            <Row label={t('console.users.sanctions.category')}>{category}</Row>
          )}
          <Row label={t('console.users.sanctions.actor')}>
            <UserChip
              member={
                row.actor === null
                  ? null
                  : { id: row.actor.user_id, displayName: row.actor.display_name }
              }
              canOpen
            />
          </Row>
        </>
      )}
    </li>
  );
}

function categoryLabel(t: TFunction, category: string): string {
  return t(`console.reports.category.${category}`, {
    defaultValue: t('console.users.reports.categoryUnknown'),
  });
}

function statusTone(status: string): StatusTone {
  return Object.hasOwn(REPORT_STATUS_TONE, status)
    ? REPORT_STATUS_TONE[status as keyof typeof REPORT_STATUS_TONE]
    : 'neutral';
}

function statusIcon(status: string) {
  return Object.hasOwn(REPORT_STATUS_ICON, status)
    ? REPORT_STATUS_ICON[status as keyof typeof REPORT_STATUS_ICON]
    : undefined;
}

function reportStatusLabel(t: TFunction, status: string): string {
  return t(`console.reports.status.${status}`, {
    defaultValue: t('console.users.reports.statusUnknown'),
  });
}

/** The Reports block: the two counts, each with its list of links when there is any. */
export function ReportsBlock({ reports }: { reports: UserDetail['reports'] }) {
  const { t } = useTranslation();
  const listed = Math.max(
    reports.received - reports.received_recent.length,
    reports.filed - reports.filed_recent.length,
  );
  return (
    <Block title={t('console.users.block.reports')}>
      <Row label={t('console.users.reports.received')}>{reports.received}</Row>
      <Row label={t('console.users.reports.filed')}>{reports.filed}</Row>
      <ReportList label={t('console.users.reports.received')} links={reports.received_recent} />
      <ReportList label={t('console.users.reports.filed')} links={reports.filed_recent} />
      {listed > 0 ? (
        <p className="text-muted-foreground">{t('console.users.reports.newest')}</p>
      ) : null}
    </Block>
  );
}

function ReportList({ label, links }: { label: string; links: ReportLink[] }) {
  const { t } = useTranslation();
  const heading = useId();
  if (links.length === 0) return null;
  return (
    <div className="grid gap-1">
      <p id={heading} className="font-medium">
        {label}
      </p>
      <ul aria-labelledby={heading} className="grid gap-1">
        {links.map((link) => (
          <li key={link.id} className="flex flex-wrap items-center gap-x-3">
            <Link
              to={`/reports/${link.id}`}
              className="inline-flex min-h-12 items-center text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {categoryLabel(t, link.category)}
            </Link>
            <StatusBadge
              tone={statusTone(link.status)}
              icon={statusIcon(link.status)}
              label={reportStatusLabel(t, link.status)}
            />
            <DateTime at={link.created_at} />
          </li>
        ))}
      </ul>
    </div>
  );
}
