// What a staff member has typed for one registry key, and what it means (design 06 §11): a draft is text (or a
// checked box), turned into the JSON value the key holds, then checked against the key's value_schema so the form
// can hold back an edit that the server would refuse. The server checks again on every save.
import {
  settingValueIssue,
  type JsonValue,
  type SettingIssue,
  type SettingRow,
} from '@cousj/schemas';

export type Draft = string | boolean;
export type Parsed =
  { value: JsonValue; issue: null } | { value: null; issue: SettingIssue | { rule: 'json' } };

/** The draft a field starts from: the stored value as the field shows it. */
export function draftOf(row: SettingRow): Draft {
  const { value } = row;
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return JSON.stringify(value, null, 2);
}

/** The value a draft stands for, or the rule it breaks. */
export function parseDraft(row: SettingRow, draft: Draft): Parsed {
  // A schema without a type (an enum of numbers, say) is read as the type of the stored value.
  const declared = row.value_schema['type'];
  const stored = row.value;
  const type =
    typeof declared === 'string'
      ? declared
      : typeof stored === 'number'
        ? 'number'
        : Array.isArray(stored)
          ? 'array'
          : typeof stored === 'object' && stored !== null
            ? 'object'
            : null;
  let value: JsonValue;
  if (typeof draft === 'boolean') {
    value = draft;
  } else if (type === 'integer' || type === 'number') {
    const text = draft.trim();
    if (!/^-?[0-9]+(\.[0-9]+)?$/.test(text)) return { value: null, issue: { rule: 'type' } };
    value = Number(text);
  } else if (type === 'array' || type === 'object') {
    try {
      value = JSON.parse(draft) as JsonValue;
    } catch {
      return { value: null, issue: { rule: 'json' } };
    }
  } else {
    value = draft;
  }
  const issue = settingValueIssue(row.value_schema, value);
  return issue === null ? { value, issue: null } : { value: null, issue };
}

/** A value as the diff and the read-only view print it. */
export function showValue(value: JsonValue): string {
  return JSON.stringify(value);
}
