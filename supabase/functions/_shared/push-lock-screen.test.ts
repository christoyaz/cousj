// PT-PRIV-05 (08 §25.4; 03 §3.20 "Lock-screen text is always generic"): what a lock screen can show is a fixed
// sentence from the catalogue. No text has a place for a name, a time, an amount or a message, and no push text
// is outside the list the dispatcher reads. What else travels with it (type, id and link) is notify-dispatch's test.
// Seeing it on a real lock screen is a phone check.
import assert from 'node:assert/strict';
import en from '../../../packages/i18n/en.json' with { type: 'json' };
import { PUSH_KEYS, pushText } from './push-text.ts';

const catalogue: Record<string, string> = en;

Deno.test('PT-PRIV-05: every lock-screen text is a fixed sentence with nothing filled in', () => {
  for (const key of PUSH_KEYS) {
    const text = pushText(key);
    assert.ok(text, key);
    assert.doesNotMatch(text, /[{}$%<>]/, key);
  }
});

Deno.test('PT-PRIV-05: the lock-screen keys are all of the catalogue push texts, no other', () => {
  const texts = Object.keys(catalogue).filter(
    (key) => key.startsWith('push.') && !key.startsWith('push.channel.'),
  );
  assert.deepEqual(texts.sort(), [...PUSH_KEYS].sort());
});
