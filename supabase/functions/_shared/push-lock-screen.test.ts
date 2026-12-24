// PT-PRIV-05 (08 §25.4; 03 §3.20 "Lock-screen text is always generic"): what a lock screen can show is a fixed
// sentence from the catalogue. No text has a place for a name, a place, an amount or a message, and no push text
// is outside the list the dispatcher reads. Since B34 (05 S0-122) a title and a trip line also exist: a title has
// no slot at all, a trip line has the trip's day and time as its only slots. What else travels with it (type, id and link) is notify-dispatch's test.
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
    (key) =>
      key.startsWith('push.') &&
      !key.startsWith('push.channel.') &&
      !key.startsWith('push.title.') &&
      !key.startsWith('push.at.'),
  );
  assert.deepEqual(texts.sort(), [...PUSH_KEYS].sort());
});

Deno.test('PT-PRIV-05: a title has no slot, a trip line only the trip day and time', () => {
  const titles = Object.keys(catalogue).filter((key) => key.startsWith('push.title.'));
  const lines = Object.keys(catalogue).filter((key) => key.startsWith('push.at.'));
  assert.ok(titles.length > 0 && lines.length > 0);
  for (const key of titles) assert.doesNotMatch(catalogue[key] ?? '', /[{}$%<>]/, key);
  for (const key of lines) {
    const text = catalogue[key] ?? '';
    assert.match(text, /\{\{day\}\} \{\{time\}\}/, key);
    assert.doesNotMatch(text.replace('{{day}} {{time}}', ''), /[{}$%<>]/, key);
  }
});
