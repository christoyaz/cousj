// The settings registry as the console reads and saves it (B45 part 2; 06 §9.9, §9.10, §11): the rows of
// admin_list_settings() and the new versions admin_update_settings() answers with, plus the client-side check of a
// value against its key's `value_schema` (the small JSON-schema subset of 03 §1.6: type, enum, minimum, maximum,
// items). The check only tells the form which edits to hold back and why; the server runs its own on every save.
// A malformed answer is null (a fault, never a half-drawn page); a key not named here (`updated_by`) is dropped.
import { z } from 'zod';

const instant = z.iso.datetime({ offset: true });

/** Any JSON value: a setting's value and its schema's own bounds are plain JSON. */
export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
const json: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(json),
    z.record(z.string(), json),
  ]),
);

const settingRow = z.object({
  key: z.string().min(1),
  value: json,
  value_schema: z.record(z.string(), json),
  editable: z.boolean(),
  group: z.string(),
  phase: z.string(),
  description_key: z.string().nullable(),
  version: z.number().int().nonnegative(),
  updated_at: instant,
  reason: z.string().nullable(),
});

const settingSaved = z.object({
  key: z.string().min(1),
  value: json,
  version: z.number().int().positive(),
  updated_at: instant,
});

// One saved version of a key, as admin_settings_history sends it (06 §10): the old and the new value, the reason and the
// time; never who saved it. A value the audit log withheld (an e-mail, a phone number or a coordinate in it) is the
// string "withheld" in place of the value.
const settingVersion = z.object({
  version: z.number().int().positive(),
  old: json,
  new: json,
  reason: z.string().nullable(),
  at: instant,
});

export type SettingRow = z.infer<typeof settingRow>;
export type SettingSaved = z.infer<typeof settingSaved>;
export type SettingVersion = z.infer<typeof settingVersion>;

export function parseAdminSettings(answer: unknown): SettingRow[] | null {
  const parsed = z.array(settingRow).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

export function parseSettingsSaved(answer: unknown): SettingSaved[] | null {
  const parsed = z.array(settingSaved).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

/** The saved versions of one key, in the order the server sent them (newest first); null for a malformed answer. */
export function parseSettingsHistory(answer: unknown): SettingVersion[] | null {
  const parsed = z.array(settingVersion).safeParse(answer);
  return parsed.success ? parsed.data : null;
}

// JSON with every object's keys in one order, so two values compare as jsonb does.
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );

/** The first rule a value breaks, with the bound when it is a number bound; null when the value fits. */
export type SettingIssue =
  { rule: 'type' | 'integer' | 'enum' } | { rule: 'minimum' | 'maximum'; bound: number };

const bound = (schema: Record<string, JsonValue>, name: string): number | null => {
  const value = schema[name];
  return typeof value === 'number' ? value : null;
};

export function settingValueIssue(
  schema: Record<string, JsonValue>,
  value: unknown,
): SettingIssue | null {
  const type = schema['type'];
  if (type === 'integer' || type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) return { rule: 'type' };
    if (type === 'integer' && !Number.isInteger(value)) return { rule: 'integer' };
    const min = bound(schema, 'minimum');
    if (min !== null && value < min) return { rule: 'minimum', bound: min };
    const max = bound(schema, 'maximum');
    if (max !== null && value > max) return { rule: 'maximum', bound: max };
  } else if (type === 'boolean' || type === 'string') {
    if (typeof value !== type) return { rule: 'type' };
  } else if (type === 'array') {
    if (!Array.isArray(value)) return { rule: 'type' };
    const items = schema['items'];
    if (items !== null && typeof items === 'object' && !Array.isArray(items)) {
      for (const item of value) {
        const issue = settingValueIssue(items, item);
        if (issue !== null) return issue;
      }
    }
  } else if (type === 'object') {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
      return { rule: 'type' };
  }
  // As private.value_matches: a bound holds only for a number, whatever the type says.
  if (
    (bound(schema, 'minimum') ?? bound(schema, 'maximum')) !== null &&
    typeof value !== 'number'
  ) {
    return { rule: 'type' };
  }
  const allowed = schema['enum'];
  // jsonb equality, as the server compares: a list or object choice matches by content, not by reference.
  if (Array.isArray(allowed) && !allowed.some((option) => canonical(option) === canonical(value))) {
    return { rule: 'enum' };
  }
  return null;
}
