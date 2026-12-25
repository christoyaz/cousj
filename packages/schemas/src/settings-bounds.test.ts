// The shared bounds fixtures (06 §11): one list of values and value_schemas, asked of the console's check here and of
// the database's private.value_matches in tools/db/settings-bounds.int.test.ts, so the two validators cannot drift.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type JsonValue, settingValueIssue } from './admin-settings.ts';

const cases = JSON.parse(
  readFileSync(new URL('../fixtures/settings-bounds.json', import.meta.url), 'utf8'),
) as { name: string; schema: Record<string, JsonValue>; value: JsonValue; ok: boolean }[];

describe('settingValueIssue on the shared bounds fixtures', () => {
  it.each(cases)('$name', ({ schema, value, ok }) => {
    expect(settingValueIssue(schema, value) === null).toBe(ok);
  });
});
