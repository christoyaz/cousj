// What a typed draft means for a registry key (design 06 §11): the JSON value it stands for, or the rule it breaks.
import type { SettingRow } from '@cousj/schemas';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { draftOf, parseDraft, showValue } from './draft';
import { RULES_GROUPS } from './groups';

const row = (value: SettingRow['value'], value_schema: SettingRow['value_schema']): SettingRow => ({
  key: 'k',
  value,
  value_schema,
  editable: true,
  group: 'g',
  phase: 'Core',
  description_key: null,
  version: 1,
  updated_at: '2026-12-18T08:00:00+00:00',
  reason: null,
});

describe('parseDraft', () => {
  it('turns text into the number a numeric key holds, and refuses text that is not one', () => {
    const integer = row(2, { type: 'integer', minimum: 0 });
    expect(parseDraft(integer, '12')).toEqual({ value: 12, issue: null });
    expect(parseDraft(integer, '')).toEqual({ value: null, issue: { rule: 'type' } });
    expect(parseDraft(integer, '1e3')).toEqual({ value: null, issue: { rule: 'type' } });
    expect(parseDraft(integer, '2.5')).toEqual({ value: null, issue: { rule: 'integer' } });
    expect(parseDraft(row(0.5, { type: 'number', maximum: 1 }), '0.75').issue).toBeNull();
  });

  it('reads a list or object key as JSON and says when it is not JSON', () => {
    const list = row([7, 30], { type: 'array', items: { type: 'integer', minimum: 1 } });
    expect(parseDraft(list, '[7, 14]')).toEqual({ value: [7, 14], issue: null });
    expect(parseDraft(list, '[7,')).toEqual({ value: null, issue: { rule: 'json' } });
    expect(parseDraft(list, '[0]')).toEqual({ value: null, issue: { rule: 'minimum', bound: 1 } });
  });

  it('keeps a string as typed, inside its choices', () => {
    const choice = row('self', { type: 'string', enum: ['self', 'openfreemap'] });
    expect(parseDraft(choice, 'openfreemap')).toEqual({ value: 'openfreemap', issue: null });
    expect(parseDraft(choice, 'other')).toEqual({ value: null, issue: { rule: 'enum' } });
  });
});

describe('parseDraft, more shapes', () => {
  it('passes a checked box through and refuses numbers written another way', () => {
    expect(parseDraft(row(true, { type: 'boolean' }), false)).toEqual({
      value: false,
      issue: null,
    });
    const number = row(0.5, { type: 'number' });
    for (const text of ['1.', 'abc', '.5', '+5', '1e3']) {
      expect(parseDraft(number, text)).toEqual({ value: null, issue: { rule: 'type' } });
    }
  });

  it('refuses a list where an object is held, and reads a typeless schema by the stored value', () => {
    expect(parseDraft(row({ a: 1 }, { type: 'object' }), '[]')).toEqual({
      value: null,
      issue: { rule: 'type' },
    });
    const choice = row(2, { enum: [1, 2] });
    expect(parseDraft(choice, '1')).toEqual({ value: 1, issue: null });
    expect(parseDraft(choice, '3')).toEqual({ value: null, issue: { rule: 'enum' } });
  });
});

describe('RULES_GROUPS', () => {
  it('is the list the server lets a moderator read (admin_list_settings v_rules)', () => {
    const sql = readFileSync(
      resolve(process.cwd(), '../../supabase/migrations/20261221200000_b45_settings_rpcs.sql'),
      'utf8',
    );
    const body = /v_rules constant text\[\] := array\[([^\]]*)\]/.exec(sql)?.[1] ?? '';
    const server = [...body.matchAll(/'([a-z_]+)'/g)].map((match) => match[1]);
    expect([...RULES_GROUPS]).toEqual(server);
  });
});

describe('draftOf and showValue', () => {
  it('starts a field from the stored value and prints values as JSON', () => {
    expect(draftOf(row(false, { type: 'boolean' }))).toBe(false);
    expect(draftOf(row(300, { type: 'integer' }))).toBe('300');
    expect(draftOf(row('keycloak', { type: 'string' }))).toBe('keycloak');
    expect(JSON.parse(draftOf(row({ ios: '1.0.0' }, { type: 'object' })) as string)).toEqual({
      ios: '1.0.0',
    });
    expect(showValue('keycloak')).toBe('"keycloak"');
    expect(showValue(2)).toBe('2');
  });
});
