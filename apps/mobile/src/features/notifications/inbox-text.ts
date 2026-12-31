// The words of one inbox row (05 M43: "title/body rendered on the device from notifications.<type>.title|body
// with params"), from its type and its ctx (02 §6.6.1: ids, names and times, never a coordinate or a message
// body). The copy draft gives a sentence to four types only (docs/design/copy/en.draft.json, the S10-Inbox
// board): request.created, reminder.t60, trip.edited and invite.accepted. Every other type, and a row whose
// ctx lacks a value its title needs, is 05 M43's generic row "Trip update"; a second line whose values are
// missing is left out. The ctx names read here are a contract with the steps that emit notifications, which
// must write them (decisions log, Sat 28 Nov 2026): `member_name` and `driver_name` (full names), `campus_id`
// (03 §3.20's own name) and `direction`, and the instants `departure_at`, `pickup_at`, `old_departure_at` and
// `new_departure_at`; the campus is shown by its code from the campuses table, as the board draws it.
// B34 (Done when 2): every event of 03 §3.20's catalogue has a title of its own that needs no ctx value; a
// sentence with a name falls back to it when the name is missing, and a trip event's second line names the trip.
// Only a type the app does not know is "Trip update" (05 M43).
import type { AppIconName } from '@cousj/design-tokens/icons';
import { tk } from '@cousj/i18n';
import type { TFunction } from 'i18next';
import { formatDate, formatTime, formatWeekday, pickupRange } from '../../lib/time';

/** A notification's ctx: flat string, number and boolean values (02 `private.params_ok`). */
export type NotificationCtx = Readonly<Record<string, string | number | boolean>>;

export interface InboxText {
  icon: AppIconName;
  goodNews: boolean;
  title: string;
  description?: string;
  descriptionSpoken?: string;
  /** What staff wrote (to a trip's members, a sanctioned member or a contest's parties), or the app's own advice (a
   * skipped week); the row shows it whole. */
  message?: string;
}

function text(ctx: NotificationCtx, name: string): string | undefined {
  const value = ctx[name];
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

function instant(ctx: NotificationCtx, name: string): Date | undefined {
  const value = text(ctx, name);
  if (value === undefined) return undefined;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? undefined : at;
}

const CANCEL_REASONS = {
  car_problem: tk('trip.cancel.reason.car_problem'),
  illness: tk('trip.cancel.reason.illness'),
  schedule_change: tk('trip.cancel.reason.schedule_change'),
  emergency: tk('trip.cancel.reason.emergency'),
} as const;

/** The driver's cancel reason (03 BK-10, in ctx when late): their words, else the one picked; "Other" says nothing. */
function cancelReason(t: TFunction, ctx: NotificationCtx): string | undefined {
  const words = text(ctx, 'reason_text');
  if (words !== undefined) return words;
  const code = text(ctx, 'reason_code');
  return code !== undefined && Object.hasOwn(CANCEL_REASONS, code)
    ? t(CANCEL_REASONS[code as keyof typeof CANCEL_REASONS])
    : undefined;
}

/** The trip's campus code and direction, when the ctx names a campus of the list. */
function campusOf(ctx: NotificationCtx, codes: ReadonlyMap<string, string>) {
  const id = text(ctx, 'campus_id');
  const code = id === undefined ? undefined : codes.get(id);
  const direction = ctx['direction'];
  if (code === undefined || (direction !== 'to_campus' && direction !== 'from_campus')) {
    return undefined;
  }
  return { code, toCampus: direction === 'to_campus' };
}

/** "Mon 12 Oct · to CST" (trip.line.short.*), or nothing when a value is missing. */
function tripLine(t: TFunction, ctx: NotificationCtx, codes: ReadonlyMap<string, string>) {
  const campus = campusOf(ctx, codes);
  const departure = instant(ctx, 'departure_at');
  if (campus === undefined || departure === undefined) return undefined;
  const params = { date: formatDate(departure), campusCode: campus.code };
  return campus.toCampus ? t('trip.line.short.to', params) : t('trip.line.short.from', params);
}

/** A reminder's second line: the pickup or the departure with the driver for a passenger, the trip for a driver. */
function reminder(
  t: TFunction,
  ctx: NotificationCtx,
  codes: ReadonlyMap<string, string>,
  driver: string | undefined,
): Pick<InboxText, 'description' | 'descriptionSpoken'> {
  if (driver === undefined) return { description: tripLine(t, ctx, codes) };
  const campus = campusOf(ctx, codes);
  if (campus === undefined) return {};
  if (campus.toCampus) {
    const pickup = instant(ctx, 'pickup_at');
    if (pickup === undefined) return {};
    const range = pickupRange(pickup);
    // The catalogue writes the range as formatTimeRange does: a thin space and a word joiner on each side
    // of the en dash (07 §8.4).
    const params = { from: formatTime(range.from), to: formatTime(range.to), driver };
    return {
      description: t('notifications.reminder.t60.body.to', params),
      descriptionSpoken: t('notifications.reminder.t60.body.to.a11y', params),
    };
  }
  const departure = instant(ctx, 'departure_at');
  if (departure === undefined) return {};
  return {
    description: t('notifications.reminder.t60.body.from', {
      campusCode: campus.code,
      time: formatTime(departure),
      driver,
    }),
  };
}

const GENERIC = { icon: 'inbox', goodNews: false } as const;

interface Sentence {
  icon: AppIconName;
  /** The title with no ctx value. */
  title: string;
  /** A trip event: its second line names the trip ("Mon 12 Oct · to CST"). */
  trip: boolean;
  goodNews?: true;
}

const trip = (icon: AppIconName, title: string, goodNews?: true): Sentence =>
  goodNews === undefined ? { icon, title, trip: true } : { icon, title, trip: true, goodNews };
const account = (icon: AppIconName, title: string, goodNews?: true): Sentence =>
  goodNews === undefined ? { icon, title, trip: false } : { icon, title, trip: false, goodNews };

/** 03 §3.20's event catalogue, each event with its icon and its title (B34). */
const SENTENCES: Readonly<Record<string, Sentence>> = {
  'request.created': trip('pin.other', tk('notifications.request.created.title.plain')),
  'request.accepted': trip('accept', tk('notifications.request.accepted.title'), true),
  'request.declined': trip('decline', tk('notifications.request.declined.title')),
  'request.expired': trip('status.expired', tk('notifications.request.expired.title')),
  'request.cancelled': trip('cancel', tk('notifications.request.cancelled.title')),
  'request.withdrawn': trip('cancel', tk('notifications.request.withdrawn.title')),
  'request.auto_withdrawn': trip('status.info', tk('notifications.request.auto_withdrawn.title')),
  'request.needs_funds': trip('wallet', tk('notifications.request.needs_funds.title')),
  'invite.created': trip('invite', tk('notifications.invite.created.title')),
  'invite.accepted': trip('status.ok', tk('notifications.invite.accepted.title.plain'), true),
  'invite.declined': trip('decline', tk('notifications.invite.declined.title')),
  'invite.expired': trip('status.expired', tk('notifications.invite.expired.title')),
  'trip.edited': trip('edit', tk('notifications.trip.edited.title.plain')),
  'trip.route_changed': trip('detour', tk('notifications.trip.route_changed.title')),
  'trip.cancelled': trip('cancel', tk('notifications.trip.cancelled.title')),
  'trip.started': trip('live', tk('notifications.trip.started.title')),
  'trip.materialised': trip('repeat', tk('notifications.trip.materialised.title')),
  'series.holiday_skipped': trip('repeat', tk('notifications.series.holiday_skipped.title')),
  'series.conflict_skipped': trip('repeat', tk('notifications.series.conflict_skipped.title')),
  'trip.holiday_prompt': trip('status.warning', tk('notifications.trip.holiday_prompt.title')),
  'booking.cancelled_by_passenger': trip(
    'cancel',
    tk('notifications.booking.cancelled_by_passenger.title'),
  ),
  'booking.removed_by_driver': trip('cancel', tk('notifications.booking.removed_by_driver.title')),
  'booking.cancelled_by_system': trip(
    'cancel',
    tk('notifications.booking.cancelled_by_system.title'),
  ),
  'booking.renewed': trip('repeat', tk('notifications.booking.renewed.title')),
  'booking.renewed_price_up': trip(
    'status.warning',
    tk('notifications.booking.renewed_price_up.title'),
  ),
  'booking.renewal_needs_funds': trip(
    'wallet',
    tk('notifications.booking.renewal_needs_funds.title'),
  ),
  'booking.renewal_skipped': trip(
    'status.warning',
    tk('notifications.booking.renewal_skipped.title'),
  ),
  'series_booking.ended': trip('repeat', tk('notifications.series_booking.ended.title')),
  'series_booking.week_skipped': trip(
    'repeat',
    tk('notifications.series_booking.week_skipped.title'),
  ),
  'reminder.t60': trip('time', tk('notifications.reminder.t60.title')),
  'reminder.t15': trip('time', tk('notifications.reminder.t15.title')),
  'driver.at_pickup': trip('pickup', tk('notifications.driver.at_pickup.title')),
  'noshow.marked': trip('absent', tk('notifications.noshow.marked.title')),
  'driver_no_show.reported': trip('absent', tk('notifications.driver_no_show.reported.title')),
  'late_arrival.marked': trip('time', tk('notifications.late_arrival.marked.title')),
  'arrival.recorded': trip('arrived', tk('notifications.arrival.recorded.title')),
  'contest.opened': trip('status.warning', tk('notifications.contest.opened.title')),
  'contest.resolved': trip('status.info', tk('notifications.contest.resolved.title')),
  'message.new': trip('send', tk('notifications.message.new.title')),
  'rating.requested': trip('status.info', tk('notifications.rating.requested.title')),
  'rating.revealed': trip('status.info', tk('notifications.rating.revealed.title')),
  'trip.security_cancelled': trip('cancel', tk('notifications.trip.security_cancelled.title')),
  'live.started': trip('live', tk('notifications.live.started.title')),
  'wallet.hold_created': trip('held', tk('notifications.wallet.hold_created.title')),
  'saved_search.match': trip('action.find', tk('notifications.saved_search.match.title')),
  'wallet.topup_completed': account('wallet', tk('notifications.wallet.topup_completed.title')),
  'wallet.topup_failed': account('status.error', tk('notifications.wallet.topup_failed.title')),
  'wallet.released': account('released', tk('notifications.wallet.released.title')),
  'wallet.refunded': account('refund', tk('notifications.wallet.refunded.title')),
  'wallet.release_blocked': account('held', tk('notifications.wallet.release_blocked.title')),
  'wallet.withdrawal_completed': account(
    'withdraw',
    tk('notifications.wallet.withdrawal_completed.title'),
  ),
  'wallet.withdrawal_failed': account(
    'status.error',
    tk('notifications.wallet.withdrawal_failed.title'),
  ),
  'wallet.disabled': account('wallet', tk('notifications.wallet.disabled.title')),
  'moderation.warned': account('status.warning', tk('notifications.moderation.warned.title')),
  'moderation.suspended': account('status.error', tk('notifications.moderation.suspended.title')),
  'moderation.banned': account('status.error', tk('notifications.moderation.banned.title')),
  'moderation.lifted': account('status.ok', tk('notifications.moderation.lifted.title'), true),
  'report.received': account('report', tk('notifications.report.received.title')),
  'report.closed': account('report', tk('notifications.report.closed.title')),
  'export.ready': account('export', tk('notifications.export.ready.title')),
  'content.removed': account('status.warning', tk('notifications.content.removed.title')),
  'vehicle.review_decided': account(
    'car.details',
    tk('notifications.vehicle.review_decided.title'),
  ),
  'staff.report_new': account('report', tk('notifications.staff.report_new.title')),
  'staff.report_escalated': account('report', tk('notifications.staff.report_escalated.title')),
  'staff.contest_new': account('status.warning', tk('notifications.staff.contest_new.title')),
  'staff.admin_granted': account('settings', tk('notifications.staff.admin_granted.title')),
  'staff.fuel_price_pending': account(
    'status.pending',
    tk('notifications.staff.fuel_price_pending.title'),
  ),
  'staff.fuel_price_failed': account(
    'status.error',
    tk('notifications.staff.fuel_price_failed.title'),
  ),
  'staff.settlement_failed': account(
    'status.error',
    tk('notifications.staff.settlement_failed.title'),
  ),
  'staff.release_blocked': account('held', tk('notifications.staff.release_blocked.title')),
  'staff.wallet_invariants_red': account(
    'status.error',
    tk('notifications.staff.wallet_invariants_red.title'),
  ),
  'staff.core_invariants_red': account(
    'status.error',
    tk('notifications.staff.core_invariants_red.title'),
  ),
};

/** A skipped week's row (B37 8e-2): the title with the trip's date when the ctx has it, and the second sentence when it applies. */
function skippedWeek(
  t: TFunction,
  ctx: NotificationCtx,
  plain: InboxText,
  words: { dated: string; body: string; withBody: boolean },
): InboxText {
  const departure = instant(ctx, 'departure_at');
  const title =
    departure === undefined ? plain.title : t(words.dated, { date: formatDate(departure) });
  return words.withBody ? { ...plain, title, message: t(words.body) } : { ...plain, title };
}

/** The row's icon and words; never throws. */
export function inboxText(
  t: TFunction,
  type: string,
  ctx: NotificationCtx,
  codes: ReadonlyMap<string, string>,
): InboxText {
  const sentence = Object.hasOwn(SENTENCES, type) ? SENTENCES[type] : undefined;
  if (sentence === undefined) return { ...GENERIC, title: t('notifications.unknown.title') };
  const plain: InboxText = {
    icon: sentence.icon,
    goodNews: sentence.goodNews === true,
    title: t(sentence.title),
    description: sentence.trip ? tripLine(t, ctx, codes) : undefined,
  };
  const member = text(ctx, 'member_name');
  const driver = text(ctx, 'driver_name');
  switch (type) {
    case 'request.created':
      if (member === undefined) return plain;
      return { ...plain, title: t('notifications.request.created.title', { name: member }) };
    case 'request.withdrawn':
      // 03 §3.20: a driver's withdrawn invite reaches the passenger as request.withdrawn with ctx kind 'invite'.
      return ctx['kind'] === 'invite'
        ? { ...plain, title: t('notifications.invite.withdrawn.title') }
        : plain;
    case 'booking.renewal_skipped':
      // 03 §3.6 step 2 as built (B37 8e-2): one sentence for each side that never names a cause; the date from the trip's departure.
      return skippedWeek(t, ctx, plain, {
        dated: tk('notifications.booking.renewal_skipped.title.dated'),
        body: tk('notifications.booking.renewal_skipped.body'),
        withBody: true,
      });
    case 'series_booking.week_skipped':
      return skippedWeek(t, ctx, plain, {
        dated: tk('notifications.series_booking.week_skipped.title.dated'),
        body: tk('notifications.series_booking.week_skipped.body'),
        withBody: ctx['seat_open'] === true,
      });
    case 'invite.accepted':
      if (member === undefined) return plain;
      return { ...plain, title: t('notifications.invite.accepted.title', { name: member }) };
    case 'reminder.t60':
    case 'reminder.t15':
      return { ...plain, ...reminder(t, ctx, codes, driver) };
    case 'trip.route_changed':
    case 'trip.cancelled': {
      const departure = instant(ctx, 'departure_at');
      // The reason first: the title already names the day, and a long second line is cut at its end.
      const why = type === 'trip.cancelled' ? cancelReason(t, ctx) : undefined;
      const description =
        why === undefined
          ? plain.description
          : [why, plain.description].filter((part) => part !== undefined).join(' · ');
      if (driver === undefined || departure === undefined) return { ...plain, description };
      const params = { driver, day: formatWeekday(departure, 'long') };
      const title =
        type === 'trip.cancelled'
          ? t('notifications.trip.cancelled.title.named', params)
          : t('notifications.trip.route_changed.title.named', params);
      return { ...plain, title, description };
    }
    case 'trip.edited': {
      const departure = instant(ctx, 'departure_at');
      const before = instant(ctx, 'old_departure_at');
      const after = instant(ctx, 'new_departure_at');
      const change =
        before === undefined || after === undefined
          ? plain.description
          : t('notifications.trip.edited.departure', {
              old: formatTime(before),
              new: formatTime(after),
            });
      // The arrow is not read as words: the spoken line says both times (design a11y-annotations P12).
      const spoken =
        before === undefined || after === undefined
          ? {}
          : {
              descriptionSpoken: t('notifications.trip.edited.departure.a11y', {
                old: formatTime(before),
                new: formatTime(after),
              }),
            };
      if (driver === undefined || departure === undefined) {
        return { ...plain, description: change, ...spoken };
      }
      return {
        ...plain,
        title: t('notifications.trip.edited.title', {
          driver,
          day: formatWeekday(departure, 'long'),
        }),
        description: change === plain.description ? undefined : change,
        ...spoken,
      };
    }
    case 'trip.security_cancelled':
    case 'moderation.warned':
    case 'moderation.suspended':
    case 'moderation.banned':
    case 'content.removed':
      // 06 §9.3 and §5 p_user_message: the moderator's words to the member.
      return { ...plain, message: text(ctx, 'user_message') };
    case 'contest.resolved': {
      // 06 §9.5: the outcome and the message. Both parties get it, so the title does not say "your".
      const title =
        ctx['outcome'] === 'accepted'
          ? t('notifications.contest.resolved.accepted')
          : ctx['outcome'] === 'not_accepted'
            ? t('notifications.contest.resolved.notAccepted')
            : plain.title;
      return { ...plain, title, message: text(ctx, 'message') };
    }
    default:
      return plain;
  }
}
