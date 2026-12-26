// The lock-screen texts (design 03 §3.20 "Lock-screen text is always generic"; APP-CONCEPT §2; B13b): the
// generic keys `push.*` of packages/i18n, in English, and nothing else. A push never carries a name, a place,
// an amount or a message text. Since B34 (05 S0-122) a push has a short title (its kind) and one line that, for
// a trip's event, adds the trip's day and time and, for a message, the recipient's side of the trip: the
// parameters `{title_kind, day, time, role}` and nothing else. A key the catalogue lacks gives no text, so the
// dispatcher sends nothing rather than something unchecked.
import en from '../../../packages/i18n/en.json' with { type: 'json' };
import { tk } from '../../../packages/i18n/index.ts';

/** 03 §3.20's generic keys, marked so tools/checks/i18n.ts counts them as used. */
export const PUSH_KEYS: readonly string[] = [
  tk('push.request'),
  tk('push.invite'),
  tk('push.trip_update'),
  tk('push.reminder_60'),
  tk('push.reminder_15'),
  tk('push.message'),
  tk('push.action_needed'),
  tk('push.wallet'),
  tk('push.account'),
  tk('push.rating'),
  tk('push.staff'),
  tk('push.saved_search'),
];

const catalogue: Record<string, string> = en;

export function pushText(key: string): string | undefined {
  return PUSH_KEYS.includes(key) ? catalogue[key] : undefined;
}

/** The title of each kind (05 S0-122), marked so tools/checks/i18n.ts counts the keys as used. */
const TITLE: Readonly<Record<string, string>> = {
  'push.request': tk('push.title.request'),
  'push.invite': tk('push.title.invite'),
  'push.trip_update': tk('push.title.trip_update'),
  'push.reminder_60': tk('push.title.reminder_60'),
  'push.reminder_15': tk('push.title.reminder_15'),
  'push.message': tk('push.title.message'),
  'push.action_needed': tk('push.title.action_needed'),
  'push.wallet': tk('push.title.wallet'),
  'push.account': tk('push.title.account'),
  'push.rating': tk('push.title.rating'),
  'push.staff': tk('push.title.staff'),
  'push.saved_search': tk('push.title.saved_search'),
};

/** The line that names the trip's day and time, for the kinds that are about one trip. */
const AT: Readonly<Record<string, string>> = {
  'push.request': tk('push.at.request'),
  'push.invite': tk('push.at.invite'),
  'push.trip_update': tk('push.at.trip_update'),
  'push.reminder_60': tk('push.at.reminder_60'),
  'push.reminder_15': tk('push.at.reminder_15'),
  'push.message': tk('push.at.message'),
  'push.action_needed': tk('push.at.action_needed'),
  'push.rating': tk('push.at.rating'),
};
/**
 * A line that depends on the recipient's side of the trip (05 S0-122's `role`): a message says whose it is; a
 * passenger's reminder runs from the pickup, which can differ from the trip's departure time, so it names the
 * pickup, not the leaving.
 */
const AT_BY_ROLE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'push.message': {
    driver: tk('push.at.message.driver'),
    passenger: tk('push.at.message.passenger'),
  },
  'push.reminder_60': { passenger: tk('push.at.reminder_60.passenger') },
  'push.reminder_15': { passenger: tk('push.at.reminder_15.passenger') },
};

const BEIRUT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Beirut',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The trip's day ("Mon") and time ("07:30") in business time (Asia/Beirut), or undefined for no valid instant. */
export function tripDayTime(
  tripAt: string | null | undefined,
): { day: string; time: string } | undefined {
  if (tripAt === null || tripAt === undefined) return undefined;
  const instant = new Date(tripAt);
  if (Number.isNaN(instant.getTime())) return undefined;
  const parts = Object.fromEntries(
    BEIRUT.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  const { weekday, hour, minute } = parts;
  if (weekday === undefined || hour === undefined || minute === undefined) return undefined;
  return { day: weekday, time: `${hour}:${minute}` };
}

export interface PushContent {
  title: string;
  body: string;
}

/**
 * The title and the line of one push (05 S0-122): the kind's title, and the generic line, or the line with the
 * trip's day and time when the claimed row has them. No name, place, amount or message text is ever an input.
 */
export function pushContent(
  key: string,
  trip: { tripAt?: string | null; role?: string | null } = {},
): PushContent | undefined {
  const body = pushText(key);
  const title = TITLE[key];
  if (body === undefined || title === undefined) return undefined;
  const heading = catalogue[title];
  if (heading === undefined) return undefined;
  const at = tripDayTime(trip.tripAt);
  const byRole =
    trip.role === null || trip.role === undefined ? undefined : AT_BY_ROLE[key]?.[trip.role];
  const template = at === undefined ? undefined : (byRole ?? AT[key]);
  const line = template === undefined ? undefined : catalogue[template];
  if (at === undefined || line === undefined) return { title: heading, body };
  return { title: heading, body: line.replace('{{day}}', at.day).replace('{{time}}', at.time) };
}

/**
 * The Android channel each generic key is filed in (05 §10.2 step 1; B34): the channels the app makes before it
 * asks (the app part of B34 is not built yet: apps/mobile/src/lib/push.ts, design 05 §11, must create these channels before any token is registered), so the member's sound and importance per kind apply.
 * `wallet` is X6's channel, made with its flag; live_location is never a push's.
 */
const CHANNEL: Readonly<Record<string, string>> = {
  'push.request': 'requests',
  'push.invite': 'requests',
  'push.trip_update': 'trip_updates',
  'push.reminder_60': 'reminders',
  'push.reminder_15': 'reminders',
  'push.message': 'messages',
  'push.action_needed': 'trip_updates',
  'push.wallet': 'wallet',
  'push.account': 'account',
  'push.rating': 'trip_updates',
  'push.staff': 'account',
  'push.saved_search': 'trip_updates',
};

export function pushChannel(key: string): string | undefined {
  return PUSH_KEYS.includes(key) ? CHANNEL[key] : undefined;
}
