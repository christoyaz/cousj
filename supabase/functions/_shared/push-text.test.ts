// The Android channel of each lock-screen key (05 §10.2 step 1; 03 §3.20; B34): the app makes the channels,
// the dispatcher names one on each push, so Android files it where the member set its sound and importance.
import assert from 'node:assert/strict';
import { PUSH_KEYS, pushChannel, pushContent, tripDayTime } from './push-text.ts';

// 05 §10.2 step 1's channels that a push can name (live_location is the foreground-service notice's, never a
// push's); the app's channels (apps/mobile/src/lib/push.ts, not built yet: B34's app part must create all but wallet, which is X6's, before registering a token).
const CHANNELS = ['trip_updates', 'requests', 'reminders', 'messages', 'account', 'wallet'];

Deno.test("names one of 05 §10.2's channels for every generic key", () => {
  for (const key of PUSH_KEYS) {
    assert.ok(CHANNELS.includes(pushChannel(key) ?? ''), `${key} has no channel`);
  }
});

Deno.test('files each kind of push in its own channel', () => {
  assert.deepEqual(Object.fromEntries(PUSH_KEYS.map((key) => [key, pushChannel(key)])), {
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
    'push.saved_search': 'trip_updates',
    'push.staff': 'account',
  });
});

Deno.test('names no channel for a key outside the catalogue', () => {
  assert.equal(pushChannel('push.unknown'), undefined);
  assert.equal(pushChannel('notifications.reminder.t60.title'), undefined);
});

// B34 (05 S0-122): a title and one line; a trip's day and time in Beirut time; a message says whose it is; and
// no input of a name, place, amount or message text exists, so none can appear.
Deno.test('gives every generic key a title and its generic line when no trip is known', () => {
  for (const key of PUSH_KEYS) {
    const content = pushContent(key);
    assert.ok(content !== undefined && content.title.length > 0 && content.body.length > 0, key);
  }
  assert.deepEqual(pushContent('push.request'), {
    title: 'Ride request',
    body: 'You have a new ride request',
  });
});

Deno.test("reads the trip's day and time in Asia/Beirut, not UTC or the machine's zone", () => {
  // 2026-12-28 is a Monday: 05:30 UTC is 07:30 in Beirut in winter (UTC+2), 04:30 UTC is 07:30 in summer (UTC+3).
  assert.deepEqual(tripDayTime('2026-12-28T05:30:00+00:00'), { day: 'Mon', time: '07:30' });
  assert.deepEqual(tripDayTime('2026-07-06T04:30:00Z'), { day: 'Mon', time: '07:30' });
  // 23:30 UTC on Sunday is already Monday 01:30 in Beirut; midnight reads 00:00, not 24:00.
  assert.deepEqual(tripDayTime('2026-12-27T23:30:00Z'), { day: 'Mon', time: '01:30' });
  assert.deepEqual(tripDayTime('2026-12-27T22:00:00Z'), { day: 'Mon', time: '00:00' });
});

Deno.test('gives no day and time for a missing or invalid instant', () => {
  assert.equal(tripDayTime(null), undefined);
  assert.equal(tripDayTime(undefined), undefined);
  assert.equal(tripDayTime('not a date'), undefined);
  assert.deepEqual(pushContent('push.trip_update', { tripAt: 'not a date' }), {
    title: 'Trip update',
    body: 'Your trip has an update',
  });
});

Deno.test("puts the trip's day and time in the line of the kinds that are about one trip", () => {
  const at = '2026-12-28T05:30:00Z';
  assert.equal(
    pushContent('push.trip_update', { tripAt: at })?.body,
    'Your Mon 07:30 trip has an update',
  );
  assert.equal(
    pushContent('push.request', { tripAt: at })?.body,
    'New ride request for your Mon 07:30 trip',
  );
  assert.equal(
    pushContent('push.reminder_15', { tripAt: at })?.body,
    'Your Mon 07:30 trip leaves in about 15 minutes',
  );
  assert.equal(
    pushContent('push.reminder_60', { tripAt: at })?.body,
    'Your Mon 07:30 trip leaves in about 60 minutes',
  );
  assert.equal(
    pushContent('push.invite', { tripAt: at })?.body,
    'A driver invited you to a Mon 07:30 ride',
  );
  assert.equal(
    pushContent('push.action_needed', { tripAt: at })?.body,
    'Action needed on your Mon 07:30 trip',
  );
  assert.equal(pushContent('push.rating', { tripAt: at })?.body, 'How was your Mon 07:30 trip?');
});

Deno.test(
  "tells a passenger of the pickup, not of the trip's leaving, since the reminder runs from the pickup",
  () => {
    const at = '2026-12-28T05:30:00Z';
    assert.equal(
      pushContent('push.reminder_15', { tripAt: at, role: 'passenger' })?.body,
      'Pickup in about 15 minutes, Mon 07:30 trip',
    );
    assert.equal(
      pushContent('push.reminder_60', { tripAt: at, role: 'passenger' })?.body,
      'Pickup in about 60 minutes, Mon 07:30 trip',
    );
    assert.equal(
      pushContent('push.reminder_15', { tripAt: at, role: 'driver' })?.body,
      'Your Mon 07:30 trip leaves in about 15 minutes',
    );
  },
);

Deno.test('says whose message it is by the recipient side, never the text of it', () => {
  const at = '2026-12-28T05:30:00Z';
  assert.equal(
    pushContent('push.message', { tripAt: at, role: 'passenger' })?.body,
    'From your driver, Mon 07:30 trip',
  );
  assert.equal(
    pushContent('push.message', { tripAt: at, role: 'driver' })?.body,
    'From a passenger, Mon 07:30 trip',
  );
  assert.equal(
    pushContent('push.message', { tripAt: at, role: null })?.body,
    'New message about your Mon 07:30 trip',
  );
  assert.equal(pushContent('push.message', { role: 'driver' })?.body, 'You have a new message');
});

Deno.test('keeps wallet, account and staff pushes free of any trip time', () => {
  const at = '2026-12-28T05:30:00Z';
  for (const key of ['push.wallet', 'push.account', 'push.staff']) {
    assert.deepEqual(pushContent(key, { tripAt: at }), pushContent(key), key);
  }
});

Deno.test('gives no content for a key outside the catalogue', () => {
  assert.equal(pushContent('push.unknown', { tripAt: '2026-12-28T05:30:00Z' }), undefined);
});

Deno.test('never leaves a placeholder in a title or a line', () => {
  for (const key of PUSH_KEYS) {
    for (const role of [null, 'driver', 'passenger'] as const) {
      const content = pushContent(key, { tripAt: '2026-12-28T05:30:00Z', role });
      assert.ok(
        content !== undefined && !/\{\{|\}\}/.test(`${content.title} ${content.body}`),
        key,
      );
    }
  }
});

Deno.test('B91: a saved ride’s push says a ride matches, with no day or time', () => {
  // The member has no trip: neither “your trip” nor the hour of their commute on the lock screen.
  assert.deepEqual(
    pushContent('push.saved_search', { tripAt: '2026-12-28T05:30:00Z', role: 'passenger' }),
    { title: 'Saved ride', body: 'A ride matches a saved ride' },
  );
});
