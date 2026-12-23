// The shared bounds fixtures (06 §11): one list of values and value_schemas, asked of the console's check here and of
// the database's private.value_matches in tools/db/settings-bounds.int.test.ts, so the two validators cannot drift.
import { describe, expect, it } from 'vitest';
import cases from '../fixtures/settings-bounds.json' with { type: 'json' };
import { type JsonValue, settingValueIssue } from './admin-settings.ts';

describe('settingValueIssue on the shared bounds fixtures', () => {
  it.each(cases)('$name', ({ schema, value, ok }) => {
    expect(settingValueIssue(schema as unknown as Record<string, JsonValue>, value) === null).toBe(
      ok,
    );
  });
});
