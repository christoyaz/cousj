// C03 Report detail (design 06 §9.3 Detail): one report with its header and the reporter's text, the evidence
// snapshot as filed (the trip with stop labels, the captured messages, the request note), the reported member's
// history and the related reports. The read is audited as report.view by the server. Take and Release sit in the header
// and the Decide panel in the right-hand column (S0-136); both live in ReportActions.tsx. The attached conversation and
// its message removal follow the evidence (ReportConversation.tsx). The kept photo is in ReportPhoto.tsx. The Audit trail block (B20)
// closes the left column. Warn and Suspend sit below
// the Decide panel (ReportSanction.tsx), with "Cancel trip for safety" under them (ReportSafetyCancel.tsx). Everything a member
// wrote (the note, a trip note, a message, a request note) is drawn as plain text, never as markup (06 §2), and no
// coordinate is ever shown (R-8: the snapshot holds stop labels only). The router's guard and the server's
// `require_staff` decide who may open it.
import { adminGetReport, type ReportDetail } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { unwrap, ReadFailure } from '../../api/read-failure';
import { AuditTrail } from '../../components/AuditTrail';
import { Button } from '../../components/ui/Button';
import { DateTime } from '../../components/DateTime';
import { ErrorMessage } from '../../components/ErrorMessage';
import { StatusBadge } from '../../components/StatusBadge';
import { UserChip } from '../../components/UserChip';
import { REPORT_STATUS_ICON, REPORT_STATUS_TONE } from './labels';
import { DecidePanel, TakeRelease } from './ReportActions';
import { EvidenceMessages } from './EvidenceMessages';
import { ReportConversationPanel } from './ReportConversation';
import { ReportSafetyCancel } from './ReportSafetyCancel';
import { ReportDeparted } from './ReportDeparted';
import { ReportPhoto } from './ReportPhoto';
import { ReportSanction } from './ReportSanction';
import { Reporter } from './Reporter';
import { BackLink, LINK } from '../look';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-2 border-b border-border pb-4">
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap gap-x-3">
      <dt className="font-medium">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

export function ReportDetailPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const { id = '' } = useParams();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [now] = useState(() => new Date());
  const valid = UUID.test(id);
  const query = useQuery({
    queryKey: ['report', id],
    enabled: valid,
    // Each read writes a report.view audit row (06 §9.3): coming back to the tab is not a new view.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => unwrap(await adminGetReport(client, id, signal)),
  });

  const code = !valid
    ? 'not_found'
    : query.error instanceof ReadFailure
      ? query.error.code
      : 'unknown';
  const page = useRef<HTMLDivElement>(null);
  // The Retry button goes once the read works: focus moves to the report's title, not to the page body (2.4.3).
  const retry = () =>
    void query.refetch().then((read) => {
      if (!read.isError) setTimeout(() => page.current?.querySelector('h1')?.focus());
    });
  const failure = (
    <div className="flex flex-wrap items-center gap-3">
      <ErrorMessage code={code} reference={reference} />
      {code === 'not_found' ? null : (
        <Button variant="outline" onClick={retry} disabled={query.isFetching}>
          {t('console.table.retry')}
        </Button>
      )}
    </div>
  );

  const back = <BackLink to="/reports" label={t('console.reports.back')} />;
  // A failed re-read keeps the report already shown, with the error above it (07 5.11): only a failed first read is
  // an error page.
  if (!valid || (query.isError && query.data === undefined)) {
    return (
      <div className="grid gap-4">
        {back}
        {failure}
      </div>
    );
  }
  if (query.data === undefined) return <p role="status">{t('console.reports.loading')}</p>;
  return (
    <div ref={page} className="grid gap-4">
      {query.isError ? failure : null}
      <Detail key={query.data.id} d={query.data} now={now} back={back} />
    </div>
  );
}

function Detail({ d, now, back }: { d: ReportDetail; now: Date; back: ReactNode }) {
  const { t } = useTranslation();
  // Messages removed on this page: the evidence and the conversation hold the same ones.
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const onRemoved = (messageId: string) => setRemoved((ids) => new Set(ids).add(messageId));
  const [doneIn, setDoneIn] = useState<'evidence' | 'conversation' | null>(null);
  const doneProps = (list: 'evidence' | 'conversation') => ({
    isDone: doneIn === list,
    setDone: (done: boolean) => setDoneIn(done ? list : null),
  });
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {back}
        <div className="flex flex-wrap items-center gap-x-2">
          <h1 tabIndex={-1} className="text-2xl font-semibold">
            {t(`console.reports.category.${d.category}`)}
          </h1>
          <span className="text-2xl font-semibold">
            {t('console.reports.detail.about', {
              name: d.target?.displayName ?? t('console.member.deleted'),
            })}
          </span>
          <StatusBadge
            tone={REPORT_STATUS_TONE[d.status]}
            icon={REPORT_STATUS_ICON[d.status]}
            label={t(`console.reports.status.${d.status}`)}
          />
        </div>
        <div className="ms-auto">
          <TakeRelease d={d} />
        </div>
      </div>
      {/* Two columns by the width the page has, not the window's: at 200 % text the window stays wide (1.4.4). */}
      <div className="@container">
        <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:items-start">
          <div className="grid gap-4">
            <Section title={t('console.reports.detail.report')}>
              <dl className="grid gap-1">
                <Row label={t('console.reports.col.source')}>
                  {t(`console.reports.source.${d.source}`)}
                </Row>
                <Row label={t('console.reports.col.filed')}>
                  <DateTime at={d.createdAt} now={now} />
                </Row>
                <Row label={t('console.reports.col.target')}>
                  <UserChip member={d.target} />
                </Row>
                <Row label={t('console.reports.col.reporter')}>
                  <Reporter report={d} />
                </Row>
                <Row label={t('console.reports.col.assignee')}>
                  {d.assignedTo === null ? (
                    <span className="text-muted-foreground">{t('console.reports.unassigned')}</span>
                  ) : (
                    <UserChip member={d.assignedTo} />
                  )}
                </Row>
                {d.closedAt === null ? null : (
                  <Row label={t('console.reports.detail.closed')}>
                    <DateTime at={d.closedAt} now={now} />
                  </Row>
                )}
              </dl>
              {d.note === null ? (
                <p className="text-muted-foreground">{t('console.reports.detail.noNote')}</p>
              ) : (
                <p className="whitespace-pre-wrap">{d.note}</p>
              )}
              {d.resolutionReason === null ? null : (
                <>
                  <h3 className="font-medium">{t('console.reports.detail.resolution')}</h3>
                  <p className="whitespace-pre-wrap">{d.resolutionReason}</p>
                </>
              )}
            </Section>
            <Evidence
              d={d}
              now={now}
              removed={removed}
              onRemoved={onRemoved}
              {...doneProps('evidence')}
            />
            {d.hasConversation ? (
              <ReportConversationPanel
                d={d}
                removed={removed}
                onRemoved={onRemoved}
                {...doneProps('conversation')}
              />
            ) : null}
            <History d={d} now={now} />
            {d.related.length === 0 ? null : (
              <Section title={t('console.reports.detail.related')}>
                <ul>
                  {d.related.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-3">
                      <Link to={`/reports/${encodeURIComponent(r.id)}`} className={LINK}>
                        {t(`console.reports.category.${r.category}`)}
                      </Link>
                      <StatusBadge
                        tone={REPORT_STATUS_TONE[r.status]}
                        icon={REPORT_STATUS_ICON[r.status]}
                        label={t(`console.reports.status.${r.status}`)}
                      />
                      <DateTime at={r.createdAt} now={now} />
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            <AuditTrail entity="report" id={d.id} now={now} />
          </div>
          <div className="grid gap-4 @3xl:sticky @3xl:top-4">
            <DecidePanel d={d} />
            <ReportSanction d={d} />
            <ReportDeparted d={d} />
            <ReportSafetyCancel d={d} />
          </div>
        </div>
      </div>
    </>
  );
}

function Evidence({
  d,
  now,
  removed,
  onRemoved,
  isDone,
  setDone,
}: {
  d: ReportDetail;
  now: Date;
  removed: ReadonlySet<string>;
  onRemoved: (messageId: string) => void;
  isDone: boolean;
  setDone: (done: boolean) => void;
}) {
  const { t } = useTranslation();
  const e = d.evidence;
  if (e === null) {
    return (
      <Section title={t('console.reports.detail.evidence')}>
        <p>{t('console.reports.detail.noEvidence')}</p>
      </Section>
    );
  }
  return (
    <Section title={t('console.reports.detail.evidence')}>
      <p className="text-muted-foreground">
        {t('console.reports.detail.captured')} <DateTime at={e.capturedAt} now={now} />
      </p>
      {e.target === null || e.target.faculty === null ? null : (
        <p>{t('console.reports.detail.faculty', { faculty: e.target.faculty })}</p>
      )}
      {e.hasPhoto ? <ReportPhoto d={d} /> : null}
      {e.trip === null ? null : (
        <div className="grid gap-1">
          <p>
            {t(`console.reports.direction.${e.trip.direction}`)}{' '}
            <DateTime at={e.trip.departureAt} />{' '}
            {t(`console.reports.tripStatus.${e.trip.status}`, { defaultValue: e.trip.status })}
          </p>
          {e.trip.notes === null ? null : <p className="whitespace-pre-wrap">{e.trip.notes}</p>}
          <ol aria-label={t('console.reports.detail.stops')} className="list-inside list-decimal">
            {e.trip.stops.map((s) => (
              <li key={s.seq}>{s.label}</li>
            ))}
          </ol>
        </div>
      )}
      {e.messages.length === 0 ? null : (
        <EvidenceMessages
          d={d}
          messages={e.messages}
          removed={removed}
          onRemoved={onRemoved}
          isDone={isDone}
          setDone={setDone}
        />
      )}
      {e.requestNote === null ? null : (
        <>
          <h3 className="font-medium">{t('console.reports.detail.requestNote')}</h3>
          <p className="whitespace-pre-wrap">{e.requestNote}</p>
        </>
      )}
    </Section>
  );
}

function History({ d, now }: { d: ReportDetail; now: Date }) {
  const { t } = useTranslation();
  const h = d.targetHistory;
  const status =
    h.accountStatus === null
      ? t('console.reports.account.none')
      : t(`console.reports.account.${h.accountStatus}`, { defaultValue: h.accountStatus });
  return (
    <Section title={t('console.reports.detail.history')}>
      <p>{t('console.reports.detail.account', { status })}</p>
      <p>{t('console.reports.detail.received', { count: h.reportsReceived12m })}</p>
      <p>{t('console.reports.detail.blocking', { count: h.blockingCancellations })}</p>
      {h.sanctions.length === 0 ? (
        <p className="text-muted-foreground">{t('console.reports.detail.noSanctions')}</p>
      ) : (
        <ul>
          {h.sanctions.map((s, index) => (
            <li key={index}>
              {t(`console.reports.sanction.${s.action}`, { days: s.suspendDays ?? 0 })}{' '}
              <DateTime at={s.startsAt} now={now} />
              {s.lifted ? ` (${t('console.reports.detail.lifted')})` : ''}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
