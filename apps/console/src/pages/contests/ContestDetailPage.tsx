// C04 Contest detail (design 06 §9.4 Detail): one contest with the timeline of its booking (each event's source
// and server time, the evidence as its three buckets only, never a coordinate), the contester's reason and note,
// whether « I'm here » came before « Absent », each party's 12-month history, the related contests on the booking
// and, once decided, the decision. The read is audited as dispute.view by the server. An open contest has the
// Decide panel beside it (S0-136's two columns). The router's guard and the server's `require_staff` decide who
// may open it and who may decide.
import { adminGetDispute, type DisputeDetail, type DisputeMember } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure } from '../../api/read-failure';
import { AuditTrail } from '../../components/AuditTrail';
import { DateTime } from '../../components/DateTime';
import { ErrorMessage } from '../../components/ErrorMessage';
import { StatusBadge } from '../../components/StatusBadge';
import { UserChip } from '../../components/UserChip';
import { DecidePanel } from './DecidePanel';
import { contestLabel } from './labels';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LINK =
  'inline-flex min-h-12 items-center rounded-md text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-ring';

// A ReadFailure carries the server's code, so the route guard can see reauth_required and mfa_required.
class ReadFailed extends ReadFailure {}

const chip = (member: DisputeMember | null) =>
  member === null ? null : { id: member.id, displayName: member.display_name };

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2 rounded-md border border-border p-4">
      <h2 className="text-lg font-semibold">{title}</h2>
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

export function ContestDetailPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const { id = '' } = useParams();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [now] = useState(() => new Date());
  const valid = UUID.test(id);
  const query = useQuery({
    queryKey: ['contest', id],
    enabled: valid,
    // Each read is audited as dispute.view (06 §5.6): a page is read when opened or changed, not on focus (§8.4).
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      const result = await adminGetDispute(client, id, signal);
      if (result.error !== null) throw new ReadFailed(result.error.code);
      return result.data;
    },
  });

  const back = (
    <Link to="/contests" className={LINK}>
      {t('console.contests.back')}
    </Link>
  );
  // A failed re-read keeps the contest already shown (and the open dialog with its text): only a failed first read is an error page.
  if (!valid || (query.isError && query.data === undefined)) {
    const code = !valid
      ? 'not_found'
      : query.error instanceof ReadFailed
        ? query.error.message
        : 'unknown';
    return (
      <div className="grid gap-4">
        {back}
        <ErrorMessage code={code} reference={reference} />
      </div>
    );
  }
  if (query.data === undefined) return <p role="status">{t('console.contests.loading')}</p>;
  // The wrapper stays, so a failed re-read says so above the contest without remounting what is under it.
  return (
    <div className="grid gap-4">
      {query.isError ? (
        <ErrorMessage
          code={query.error instanceof ReadFailed ? query.error.message : 'unknown'}
          reference={reference}
        />
      ) : null}
      {/* Keyed: the dialog, the choice and the outcome belong to one contest and never carry over to another. */}
      <Detail key={query.data.id} d={query.data} now={now} back={back} />
    </div>
  );
}

function History({ title, counts }: { title: string; counts: DisputeDetail['contester_history'] }) {
  const { t } = useTranslation();
  if (counts === null) return null;
  return (
    <p>
      {t('console.contests.history', {
        who: title,
        opened: counts.opened,
        received: counts.received,
        decidedFor: counts.decided_for,
        decidedAgainst: counts.decided_against,
      })}
    </p>
  );
}

function Detail({ d, now, back }: { d: DisputeDetail; now: Date; back: ReactNode }) {
  const { t } = useTranslation();
  // What happened to this moderator's decision: the panel it was made in is gone once the contest is decided.
  const [outcome, setOutcome] = useState<'done' | 'changed' | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that opened the dialog went with the panel: focus the page's title, after the dialog lets go.
  const panelGone = outcome === 'done' || (outcome !== null && d.status !== 'open');
  useEffect(() => {
    if (!panelGone) return;
    const timer = setTimeout(() => heading.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [panelGone]);
  return (
    <div className="@container grid gap-4">
      {back}
      {outcome === 'changed' && d.status !== 'open' ? (
        <p role="alert" className="font-medium text-destructive">
          {t('console.contests.decide.changed')}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold">
          {contestLabel(t, 'subject', d.subject)}
        </h1>
        <StatusBadge
          tone={d.status === 'decided' ? 'success' : d.status === 'open' ? 'info' : 'neutral'}
          label={contestLabel(t, 'status', d.status)}
        />
      </div>
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] @3xl:items-start">
        <div className="grid gap-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Section title={t('console.contests.section.contest')}>
              <dl className="grid gap-1">
                <Row label={t('console.contests.column.opened')}>
                  <DateTime at={d.opened_at} now={now} />
                </Row>
                <Row label={t('console.contests.windowEnds')}>
                  <DateTime at={d.window_ends_at} />
                </Row>
                <Row label={t('console.contests.column.contester')}>
                  <UserChip member={chip(d.contester)} />
                </Row>
                <Row label={t('console.contests.column.otherParty')}>
                  {d.subject === 'late_arrival' && d.other_party === null ? (
                    <span className="text-muted-foreground">
                      {t('console.contests.noOtherParty')}
                    </span>
                  ) : (
                    <UserChip member={chip(d.other_party)} />
                  )}
                </Row>
                <Row label={t('console.contests.reasonLabel')}>
                  {d.reason_code === null ? '' : contestLabel(t, 'reason', d.reason_code)}
                </Row>
                <Row label={t('console.contests.column.trip')}>
                  {t(`console.contests.direction.${d.trip.direction}`, {
                    campus: d.trip.campus_code,
                    defaultValue: d.trip.campus_code,
                  })}{' '}
                  <DateTime at={d.trip.departure_at} />
                </Row>
              </dl>
              {d.note === null ? null : <p className="whitespace-pre-wrap">{d.note}</p>}
              {d.at_pickup_before_absent === null ? null : (
                <p>
                  {t(
                    `console.contests.hereBeforeAbsent.${d.at_pickup_before_absent ? 'yes' : 'no'}`,
                  )}
                </p>
              )}
            </Section>
            <Section title={t('console.contests.section.history')}>
              <History
                title={t('console.contests.column.contester')}
                counts={d.contester_history}
              />
              <History
                title={t('console.contests.column.otherParty')}
                counts={d.other_party_history}
              />
              {d.related.length === 0 ? null : (
                <>
                  <h3 className="font-medium">{t('console.contests.related')}</h3>
                  <ul>
                    {d.related.map((r) => (
                      <li key={r.id}>
                        <Link to={`/contests/${encodeURIComponent(r.id)}`} className={LINK}>
                          {contestLabel(t, 'subject', r.subject)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Section>
          </div>
          <AuditTrail entity="dispute" id={d.id} now={now} />
          <Section title={t('console.contests.timeline')}>
            <ol aria-label={t('console.contests.timeline')} className="grid gap-2">
              {d.timeline.map((e, index) => (
                <li key={index} className="flex flex-wrap items-baseline gap-x-3">
                  {e.at === null ? null : <DateTime at={e.at} />}
                  <span className="font-medium">{contestLabel(t, 'event', e.kind)}</span>
                  <span className="text-muted-foreground">
                    {contestLabel(t, 'source', e.source)}
                  </span>
                  {e.flags.map((flag) => (
                    <StatusBadge key={flag} tone="warning" label={contestLabel(t, 'flag', flag)} />
                  ))}
                  <span className="flex flex-wrap gap-x-2 text-muted-foreground">
                    {e.evidence.dist_bucket === undefined ? null : (
                      <span>
                        {t('console.contests.evidence.distance', {
                          value: contestLabel(t, 'distBucket', String(e.evidence.dist_bucket)),
                        })}
                      </span>
                    )}
                    {e.evidence.acc_bucket === undefined ? null : (
                      <span>
                        {t('console.contests.evidence.accuracy', {
                          value: contestLabel(t, 'accBucket', String(e.evidence.acc_bucket)),
                        })}
                      </span>
                    )}
                    {e.evidence.dwell_s === undefined ? null : (
                      <span>
                        {t('console.contests.evidence.dwell', { value: e.evidence.dwell_s })}
                      </span>
                    )}
                    {Object.keys(e.evidence).length === 0 ? null : (
                      <span>{t('console.contests.evidence.noCoordinates')}</span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </div>
        <div className="grid gap-4 lg:sticky lg:top-4">
          {outcome === 'done' ? <p role="status">{t('console.contests.decide.done')}</p> : null}
          {d.status === 'open' && outcome !== 'done' ? (
            <DecidePanel
              d={d}
              onDecided={() => setOutcome('done')}
              onChanged={() => setOutcome('changed')}
            />
          ) : null}
          {d.status !== 'decided' || d.decision === null ? null : (
            <Section title={t('console.contests.section.decision')}>
              <dl className="grid gap-1">
                <Row label={t('console.contests.column.decision')}>
                  {contestLabel(t, 'decision', d.decision)}
                </Row>
                <Row label={t('console.contests.decidedBy')}>
                  <UserChip member={chip(d.resolved_by)} />
                </Row>
                {d.resolved_at === null ? null : (
                  <Row label={t('console.contests.decidedAt')}>
                    <DateTime at={d.resolved_at} />
                  </Row>
                )}
              </dl>
              {d.resolution_reason === null ? null : (
                <p className="whitespace-pre-wrap">{d.resolution_reason}</p>
              )}
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
