// B34 Done when (2): every event of the notification catalogue (03 §3.20, `private.push_catalogue`) has an inbox
// sentence of its own and, when it pushes, a generic lock-screen key in the catalogue of strings. The events are
// read from the newest migration that defines the catalogue, so an event added there without a sentence turns
// this red. A sentence needs no name: a row whose ctx lacks one still says what happened (05 M43 as built, B34).
import en from '@cousj/i18n/en.json';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TFunction } from 'i18next';
import { createI18n } from '../../../lib/i18n';
import { inboxText, type NotificationCtx } from '../inbox-text';

const MIGRATIONS = join(__dirname, '../../../../../../supabase/migrations');
const CAMPUS = '3f2b8c1e-6a4d-4b7e-9c2a-1d5e8f0a7b3c';
const codes: ReadonlyMap<string, string> = new Map([[CAMPUS, 'CST']]);
const strings: Readonly<Record<string, string>> = en;

interface Entry {
  event: string;
  key: string;
}

/** The (event, generic key) rows of the newest migration that defines private.push_catalogue. */
function catalogue(): Entry[] {
  const file = readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .reverse()
    .find((name) =>
      /create (or replace )?function private\.push_catalogue\(/i.test(
        readFileSync(join(MIGRATIONS, name), 'utf8'),
      ),
    );
  if (file === undefined) throw new Error('no migration defines private.push_catalogue');
  const sql = readFileSync(join(MIGRATIONS, file), 'utf8');
  const body = sql.slice(sql.search(/function private\.push_catalogue\(/i));
  const rows = [...body.matchAll(/\('([a-z0-9_.]+)', '([a-z0-9_.]*)', '(?:high|normal|low)'\)/g)];
  return rows.map(([, event = '', key = '']) => ({ event, key }));
}

// 03 §3.20, amended Sat 28 Nov (B25) and 26 Dec 2026 (B70): X3 staff events the catalogue's list lacks.
const AMENDED = ['staff.fuel_price_failed', 'staff.settlement_failed'];

// 03 §3.20's trip events, by family.
const TRIP_EVENT =
  /^(trip|request|invite|booking|series|series_booking|reminder|late_arrival|arrival)\./;

let t: TFunction;
beforeAll(async () => {
  t = (await createI18n(en)).t;
});

describe('inboxText: a sentence for every catalogue event (B34)', () => {
  const entries = catalogue();
  const events = [...new Set([...entries.map((entry) => entry.event), ...AMENDED])];

  it('reads the catalogue (03 §3.20 lists more than 60 events)', () => {
    expect(events.length).toBeGreaterThan(60);
    expect(events).toEqual(expect.arrayContaining(['reminder.t60', 'reminder.t15', 'message.new']));
  });

  it.each(events)('%s has a title of its own, with no ctx at all', (event) => {
    const text = inboxText(t, event, {}, codes);
    expect(text.title).not.toBe('Trip update');
    expect(text.title).not.toMatch(/\{\{|notifications\./);
  });

  it('gives each event a different title', () => {
    const titles = events.map((event) => inboxText(t, event, {}, codes).title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it.each(entries.filter((entry) => entry.key !== ''))(
    '$event pushes $key, which has a lock-screen text',
    ({ key }) => {
      expect(strings[key]).toEqual(expect.any(String));
    },
  );

  it('still writes "Trip update" for a type it does not know', () => {
    expect(inboxText(t, 'trip.something_new', {}, codes).title).toBe('Trip update');
  });

  it('names the trip on the second line of a trip event, and nothing for an account event', () => {
    const ctx: NotificationCtx = {
      campus_id: CAMPUS,
      direction: 'from_campus',
      departure_at: '2026-10-12T14:30:00Z',
    };
    expect(inboxText(t, 'request.accepted', ctx, codes).description).toBe('Mon 12 Oct · from CST');
    expect(inboxText(t, 'trip.cancelled', ctx, codes).description).toBe('Mon 12 Oct · from CST');
    expect(inboxText(t, 'moderation.warned', ctx, codes).description).toBeUndefined();
  });

  // 03 §3.20 "In-app texts name the campus", T-CAMP-9, the campus by its code, as the S10-Inbox
  // board draws it. The ctx here carries no member name; 03 §3.20 lists the rows that, with one,
  // still name no campus.
  it.each(events.filter((event) => TRIP_EVENT.test(event)))(
    '%s with no member name names the campus and the direction (T-CAMP-9)',
    (event) => {
      for (const [direction, words] of [
        ['to_campus', 'to CST'],
        ['from_campus', 'from CST'],
      ] as const) {
        const ctx = { campus_id: CAMPUS, direction, departure_at: '2026-10-12T14:30:00Z' };
        expect(inboxText(t, event, ctx, codes).description).toBe(`Mon 12 Oct · ${words}`);
      }
    },
  );

  it('shows what the moderator wrote under a trip cancelled for safety (06 §9.3)', () => {
    const ctx: NotificationCtx = {
      campus_id: CAMPUS,
      direction: 'from_campus',
      departure_at: '2026-10-12T14:30:00Z',
    };
    const written = { ...ctx, user_message: 'Please do not travel.' };
    expect(inboxText(t, 'trip.security_cancelled', written, codes)).toMatchObject({
      description: 'Mon 12 Oct · from CST',
      message: 'Please do not travel.',
    });
    expect(inboxText(t, 'trip.security_cancelled', ctx, codes).message).toBeUndefined();
  });

  it('keeps the names where the ctx has them, and drops them where it does not', () => {
    expect(inboxText(t, 'request.created', { member_name: 'Maya Khoury' }, codes).title).toBe(
      'Maya Khoury asks for a seat',
    );
    expect(inboxText(t, 'request.created', {}, codes).title).toBe('New seat request');
    expect(inboxText(t, 'invite.accepted', {}, codes).title).toBe('Invite accepted');
  });

  it('titles a withdrawn invite "Invite withdrawn", and any other withdrawal "Request withdrawn" (B32)', () => {
    const ctx: NotificationCtx = { campus_id: CAMPUS, direction: 'to_campus' };
    expect(inboxText(t, 'request.withdrawn', { ...ctx, kind: 'invite' }, codes)).toMatchObject({
      icon: 'cancel',
      goodNews: false,
      title: 'Invite withdrawn',
    });
    expect(inboxText(t, 'request.withdrawn', ctx, codes).title).toBe('Request withdrawn');
    expect(inboxText(t, 'request.withdrawn', { ...ctx, kind: 'request' }, codes).title).toBe(
      'Request withdrawn',
    );
    expect(inboxText(t, 'request.withdrawn', { ...ctx, kind: 7 }, codes).title).toBe(
      'Request withdrawn',
    );
  });

  it('reminds the driver as well as the passenger, at T−60 and T−15 (B34 part 1 sends both)', () => {
    const driver: NotificationCtx = {
      campus_id: CAMPUS,
      direction: 'to_campus',
      departure_at: '2026-10-12T04:30:00Z',
      role: 'driver',
    };
    expect(inboxText(t, 'reminder.t60', driver, codes)).toMatchObject({
      title: 'Your ride is in an hour',
      description: 'Mon 12 Oct · to CST',
    });
    expect(inboxText(t, 'reminder.t15', driver, codes)).toMatchObject({
      title: 'Your ride is in 15 minutes',
      description: 'Mon 12 Oct · to CST',
    });
    const passenger: NotificationCtx = {
      campus_id: CAMPUS,
      direction: 'from_campus',
      departure_at: '2026-10-12T14:30:00Z',
      driver_name: 'Karim Haddad',
      role: 'passenger',
    };
    expect(inboxText(t, 'reminder.t15', passenger, codes).description).toBe(
      'Leaves CST 17:30 with Karim Haddad',
    );
  });

  it('names the driver and the day on a cancelled or re-routed trip', () => {
    const ctx: NotificationCtx = {
      campus_id: CAMPUS,
      direction: 'to_campus',
      departure_at: '2026-10-12T04:30:00Z',
      driver_name: 'Karim Haddad',
    };
    expect(inboxText(t, 'trip.cancelled', ctx, codes)).toMatchObject({
      title: "Karim Haddad cancelled Monday's trip",
      description: 'Mon 12 Oct · to CST',
    });
    expect(inboxText(t, 'trip.route_changed', ctx, codes)).toMatchObject({
      title: "Karim Haddad changed Monday's route",
      description: 'Mon 12 Oct · to CST',
    });
    const nameless: NotificationCtx = { ...ctx, driver_name: '' };
    expect(inboxText(t, 'trip.cancelled', nameless, codes).title).toBe('Trip cancelled');
    expect(inboxText(t, 'trip.route_changed', nameless, codes).title).toBe('Route changed');
  });

  it("shows the driver's cancel reason: their words first, else the reason they picked", () => {
    const ctx: NotificationCtx = {
      campus_id: CAMPUS,
      direction: 'to_campus',
      departure_at: '2026-10-12T04:30:00Z',
      late: true,
      reason_code: 'car_problem',
    };
    const words = { ...ctx, reason_text: 'The car would not start' };
    expect(inboxText(t, 'trip.cancelled', words, codes).description).toBe(
      'The car would not start · Mon 12 Oct · to CST',
    );
    expect(inboxText(t, 'trip.cancelled', ctx, codes).description).toBe(
      'Car problem · Mon 12 Oct · to CST',
    );
    // "Other" alone says nothing, and a code the app does not know is not shown.
    for (const reason_code of ['other', 'something_new']) {
      expect(inboxText(t, 'trip.cancelled', { ...ctx, reason_code }, codes).description).toBe(
        'Mon 12 Oct · to CST',
      );
    }
    expect(inboxText(t, 'trip.cancelled', { reason_text: 'Flat tyre' }, codes).description).toBe(
      'Flat tyre',
    );
  });

  it('draws good news only for good news', () => {
    const good = events.filter((event) => inboxText(t, event, {}, codes).goodNews);
    expect(good.sort()).toEqual(['invite.accepted', 'moderation.lifted', 'request.accepted']);
  });
});
