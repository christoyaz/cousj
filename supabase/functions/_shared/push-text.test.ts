// The Android channel of each lock-screen key (05 §10.2 step 1; 03 §3.20; B34): the app makes the channels,
// the dispatcher names one on each push, so Android files it where the member set its sound and importance.
import assert from 'node:assert/strict';
import { PUSH_KEYS, pushChannel, pushText } from './push-text.ts';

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
    'push.staff': 'account',
  });
});

Deno.test('names no channel for a key outside the catalogue', () => {
  assert.equal(pushChannel('push.unknown'), undefined);
  assert.equal(pushChannel('notifications.reminder.t60.title'), undefined);
});

// 03 T-CAMP-9 (extends T-OUT-2): a campus is a place, so no lock-screen text names one. The campuses are read
// from the migration that writes the table's first rows.
Deno.test('no lock-screen text names a campus', async () => {
  const sql = await Deno.readTextFile(
    new URL('../../migrations/20261222160000_b23_reference_rows.sql', import.meta.url),
  );
  const names = [
    ...sql.matchAll(/^ {2}\('([A-Z-]+)', '((?:[^']|'')+)', '((?:[^']|'')+)',/gm),
  ].flatMap(([, code = '', name = '', short = '']) => [code, name, short]);
  assert.equal(names.length, 27, 'nine campuses, each a code, a name and a short name');
  for (const key of PUSH_KEYS) {
    const text = (pushText(key) ?? '').toLowerCase();
    assert.notEqual(text, '', key);
    for (const name of names) {
      assert.ok(!new RegExp(`\\b${name.toLowerCase()}\\b`).test(text), `${key} names ${name}`);
    }
  }
});
