// C05 Users, detail (design 06 §9.5): one member as label and value blocks: identity (faculty only if the member gave
// it, the account state, member since, last sign-in, the e-mail only in an admin's answer), the earned Verified mark
// with its date, attestations, reports (counts), reliability (the counts of the 12-month window), blocks (a count,
// never who was blocked) and the staff roles. One read through admin_get_user, which the server audits as user.view,
// so it is not repeated by a refocus. Never shown: a member role, a place, a trip list, a chat, a list of blocks.
// The Decide panel (warn, suspend, lift; DecideControls, the controls of the Sanctions page) sits in the right column
// and uses this one read: it reads no second copy of the member, and a change of the account (here or on the Sanctions
// page) makes the next view read it again. An admin also gets "Manage roles" under the panel, a link to the Staff page
// (§9.6), where roles are granted and revoked. The Sanctions block and the report links come from the same read
// (UserHistory.tsx); the Vehicle (X1) and Ratings (X4) blocks show when the server sends them; the wallet block (X6)
// is a later part. The server decides who may read and who may act.
import { adminGetUser, type UserDetail } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { tk } from '@cousj/i18n';
import { Link, useParams } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { AuditTrail } from '../../components/AuditTrail';
import { DateTime } from '../../components/DateTime';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Button } from '../../components/ui/Button';
import { DecideControls } from '../sanctions/DecideControls';
import { accountTone, statusLabel } from '../sanctions/labels';
import { StatusBadge } from '../../components/StatusBadge';
import { BackLink, LINK } from '../look';
import { roleLabel } from '../staff/labels';
import { Block, Row } from './blocks';
import { formatDay } from './dates';
import { ReportsBlock, SanctionsBlock } from './UserHistory';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function UserDetailPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const { id = '' } = useParams();
  const valid = UUID.test(id);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const member = useQuery({
    queryKey: ['user', 'detail', id.toLowerCase()],
    enabled: valid,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) => unwrap(await adminGetUser(client, id.toLowerCase(), signal)),
  });

  const failed = member.isError ? (
    <div className="grid justify-items-start gap-4">
      <ErrorMessage
        code={member.error instanceof ReadFailure ? member.error.code : 'unknown'}
        reference={reference}
      />
      <Button variant="outline" onClick={() => void member.refetch()} disabled={member.isFetching}>
        {t('console.table.retry')}
      </Button>
    </div>
  ) : null;
  // Also after a re-read: the member read before is then not named any more, in the title or below it.
  const gone =
    !valid ||
    (member.isError && member.error instanceof ReadFailure && member.error.code === 'not_found');
  let body: ReactNode;
  if (gone) {
    body = <p role="alert">{t('console.users.detail.notFound')}</p>;
  } else if (member.data === undefined) {
    body = member.isError ? failed : <p role="status">{t('console.users.detail.loading')}</p>;
  } else {
    // A failed re-read keeps the member and what was just recorded on screen, and says so above them.
    body = (
      <>
        {failed}
        <Detail member={member.data} />
      </>
    );
  }
  return (
    <div className="@container grid gap-6">
      {/* One link that stays while the member loads, so the focus on it is not lost. */}
      <div className="flex items-center gap-2">
        <BackLink to="/users" label={t('console.users.detail.back')} />
        {gone || member.data === undefined ? null : (
          <h1 className="text-2xl font-semibold">{member.data.display_name}</h1>
        )}
      </div>
      {body}
    </div>
  );
}

function Detail({ member }: { member: UserDetail }) {
  const { t } = useTranslation();
  // Only a hint for what to show: the server refuses a role change from anyone else.
  const admin = useStaff()?.admin === true;
  const notGiven = t('console.users.notGiven');
  const { attestations, reliability } = member;
  return (
    <>
      <div className="grid gap-4 @3xl:grid-cols-[minmax(0,1fr)_22rem] @3xl:items-start">
        <div className="@container grid gap-4 self-start">
          <div className="grid gap-4 @xl:grid-cols-2 @xl:items-start">
            <Block title={t('console.users.block.identity')}>
              <Row label={t('console.users.row.faculty')}>{member.faculty ?? notGiven}</Row>
              <Row label={t('console.users.row.account')}>
                <StatusBadge
                  tone={accountTone(member.account_status)}
                  label={statusLabel(t, member.account_status)}
                />
                {member.suspended_until === null ? null : (
                  <>
                    {' '}
                    {t('console.users.row.until')} <DateTime at={member.suspended_until} />
                  </>
                )}
              </Row>
              <Row label={t('console.users.row.since')}>{formatDay(member.member_since)}</Row>
              <Row label={t('console.users.row.signIn')}>
                {member.last_sign_in === null
                  ? t('console.users.row.never')
                  : formatDay(member.last_sign_in)}
              </Row>
              {member.email === undefined || member.email === null ? null : (
                <Row label={t('console.users.row.email')}>{member.email}</Row>
              )}
            </Block>
            <Block title={t('console.users.block.verified')}>
              <p>
                {member.verified && member.verified_on !== null
                  ? t('console.users.verified.since', { date: formatDay(member.verified_on) })
                  : t('console.users.verified.none')}
              </p>
            </Block>
            <Block title={t('console.users.block.attestations')}>
              <Row label={t('console.users.attestation.age')}>
                {attestations.age_18_plus === null ? notGiven : formatDay(attestations.age_18_plus)}
              </Row>
              <Row label={t('console.users.attestation.driving')}>
                {attestations.driving === null ? notGiven : formatDay(attestations.driving)}
              </Row>
              <Row label={t('console.users.attestation.charter')}>
                {attestations.charter === null
                  ? notGiven
                  : t('console.users.attestation.charterValue', {
                      version: attestations.charter.version,
                      date: formatDay(attestations.charter.on),
                    })}
              </Row>
            </Block>
            <SanctionsBlock rows={member.sanctions} />
            <ReportsBlock reports={member.reports} />
            <Block title={t('console.users.block.reliability')}>
              <p className="text-muted-foreground">
                {t('console.users.reliability.window', { months: reliability.window_months })}
              </p>
              <Row label={t('console.users.reliability.noShows')}>{reliability.no_shows}</Row>
              <Row label={t('console.users.reliability.late')}>
                {reliability.late_cancellations}
              </Row>
              <Row label={t('console.users.reliability.lateArrivals')}>
                {reliability.late_arrivals}
              </Row>
            </Block>
            {member.vehicles === null ? null : <VehicleBlock vehicles={member.vehicles} />}
            {member.ratings === null ? null : <RatingsBlock ratings={member.ratings} />}
            <Block title={t('console.users.block.blocks')}>
              <Row label={t('console.users.blocks.system')}>
                {member.blocks.system_cancellations}
              </Row>
            </Block>
            <Block title={t('console.users.block.roles')}>
              {member.staff_roles.length === 0 ? (
                <p>{t('console.users.roles.none')}</p>
              ) : (
                <ul>
                  {member.staff_roles.map((role) => (
                    <li key={role}>{roleLabel(t, role)}</li>
                  ))}
                </ul>
              )}
            </Block>
          </div>
          <AuditTrail entity="user" id={member.user_id} />
        </div>
        <div className="grid gap-4 lg:sticky lg:top-4">
          <Block title={t('console.users.decide.title')}>
            <DecideControls
              key={member.user_id}
              member={{
                userId: member.user_id,
                displayName: member.display_name,
                accountStatus: member.account_status,
                activeActionId: member.active_action_id,
                staffTarget: member.staff_roles.length > 0,
              }}
              reportIds={[]}
            />
          </Block>
          {admin ? (
            <Link to="/staff" className={`w-fit ${LINK}`}>
              {t('console.users.decide.manageRoles')}
            </Link>
          ) : null}
        </div>
      </div>
    </>
  );
}

const RATING_TAGS = [
  ['punctual', tk('console.users.ratings.punctual')],
  ['safe_driving', tk('console.users.ratings.safeDriving')],
  ['friendly', tk('console.users.ratings.friendly')],
  ['clean_car', tk('console.users.ratings.cleanCar')],
] as const;

/** 06 §9.5 Vehicle (X1): the member's listed cars, the default first. The review status comes with X3. */
function VehicleBlock({ vehicles }: { vehicles: NonNullable<UserDetail['vehicles']> }) {
  const { t } = useTranslation();
  return (
    <Block title={t('console.users.block.vehicle')}>
      {vehicles.length === 0 ? <p>{t('console.users.vehicle.none')}</p> : null}
      {vehicles.map((car, index) => (
        <div key={index} className="grid gap-1">
          <Row label={t('console.users.vehicle.car')}>
            {car.default
              ? t('console.users.vehicle.nameDefault', car)
              : t('console.users.vehicle.name', car)}
          </Row>
          <Row label={t('console.users.vehicle.colour')}>{t(`vehicles.colour.${car.colour}`)}</Row>
          <Row label={t('console.users.vehicle.plate')}>{car.plate_hint}</Row>
        </div>
      ))}
    </Block>
  );
}

/** 06 §9.5 Ratings (X4): the average from the third rating, the count and the tag counts. */
function RatingsBlock({ ratings }: { ratings: NonNullable<UserDetail['ratings']> }) {
  const { t } = useTranslation();
  return (
    <Block title={t('console.users.block.ratings')}>
      <Row label={t('console.users.ratings.average')}>
        {ratings.average === null
          ? t('console.users.ratings.noAverage')
          : t('console.users.ratings.outOf', { average: ratings.average.toFixed(1) })}
      </Row>
      <Row label={t('console.users.ratings.count')}>{ratings.count}</Row>
      {RATING_TAGS.map(([tag, label]) =>
        (ratings.tags[tag] ?? 0) === 0 ? null : (
          <Row key={tag} label={t(label)}>
            {ratings.tags[tag]}
          </Row>
        ),
      )}
    </Block>
  );
}
