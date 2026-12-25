// VersionedSettingsForm (design 06 §8.2, §11): the registry's keys in their groups, each with its current value, unit,
// bounds and build tag. A staff member edits any number of keys, then reviews one list of old → new values inside the
// reason dialog and saves them together; every changed key goes with the version it was read at, so a second admin's
// save is a `version_conflict` and not a silent overwrite. A key the registry keeps read-only is shown disabled; a
// value that breaks its schema holds the review back, with the bound. Without `canEdit` (a moderator) the values are
// plain text. The server checks every value, pair and rule again.
import type { SettingChange } from '@cousj/api-client';
import type { SettingRow } from '@cousj/schemas';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { draftOf, parseDraft, showValue, type Draft } from '../pages/settings/draft';
import { takeLostFocus } from './focus';
import { SETTING_HELP } from './setting-help';
import { ReasonDialog, type ReasonResult } from './ReasonDialog';
import { Button } from './ui/Button';
import { Input, Textarea } from './ui/Field';

export interface VersionedSettingsFormProps {
  rows: readonly SettingRow[];
  canEdit: boolean;
  /** True while a save runs; the reason dialog stays open and cannot be confirmed twice. */
  pending: boolean;
  /** An error to show inside the reason dialog (a refused save the staff member can fix). */
  failure?: ReactNode;
  /** A key the page already says was changed by someone else, so the form does not say it twice. */
  toldKey?: string;
  onSave: (changes: SettingChange[], result: ReasonResult) => void;
}

export function VersionedSettingsForm({
  rows,
  canEdit,
  pending,
  failure,
  toldKey,
  onSave,
}: VersionedSettingsFormProps) {
  const { t } = useTranslation();
  // A draft remembers the version of the row it was typed over. When the registry is read again and the key has a new
  // version (another admin saved it, or this save landed), the draft is dropped and the new value shown, so a stale
  // edit is never sent with a newer version (that would defeat `version_conflict`).
  const [drafts, setDrafts] = useState<
    Record<string, { draft: Draft; version: number; base: unknown }>
  >({});
  const [open, setOpen] = useState(false);
  // The keys whose typed value was dropped because someone else saved them.
  const [lost, setLost] = useState<readonly string[]>([]);
  // A draft typed over a version that has since moved is dropped. When it asked for something else than the value now
  // shown, the page says so and the review closes: what is left is reviewed again, never saved as a part unseen.
  const stale = rows.filter((row) => {
    const entry = drafts[row.key];
    return entry !== undefined && entry.version !== row.version;
  });
  if (stale.length > 0) {
    // Overtaken: it asked for a change to the value it was typed over, and for something else than the value now.
    const overtaken = stale.filter((row) => {
      const entry = drafts[row.key];
      if (entry === undefined) return false;
      const parsed = parseDraft(row, entry.draft);
      if (parsed.issue !== null) return true;
      const typed = canonical(parsed.value);
      return typed !== canonical(row.value) && typed !== canonical(entry.base);
    });
    setDrafts((all) =>
      Object.fromEntries(Object.entries(all).filter(([key]) => !stale.some((r) => r.key === key))),
    );
    if (overtaken.length > 0) {
      setLost((keys) => [...new Set([...keys, ...overtaken.map((row) => row.key)])]);
      setOpen(false);
    }
  }

  const groups = [...new Set(rows.map((row) => row.group))];
  const edits = rows.flatMap((row) => {
    const entry = drafts[row.key];
    if (entry === undefined || entry.version !== row.version) return [];
    const parsed = parseDraft(row, entry.draft);
    if (parsed.issue === null && canonical(parsed.value) === canonical(row.value)) return [];
    return [{ row, parsed }];
  });
  const valid = edits.length > 0 && edits.every((edit) => edit.parsed.issue === null);
  const changes: SettingChange[] = edits.flatMap(({ row, parsed }) =>
    parsed.issue === null
      ? [{ key: row.key, value: parsed.value, expected_version: row.version }]
      : [],
  );

  // The save came back (the rows carry new versions) or the edits were undone: nothing is left to confirm.
  if (open && edits.length === 0) setOpen(false);

  if (!canEdit) {
    return (
      <div className="grid gap-6">
        <p className="text-muted-foreground">{t('console.settings.readOnly')}</p>
        {groups.map((group) => (
          <GroupSection key={group} group={group}>
            <dl className="grid gap-2">
              {rows
                .filter((row) => row.group === group)
                .map((row) => (
                  <div key={row.key} className="flex flex-wrap gap-2">
                    <dt className="font-medium wrap-anywhere">{row.key}</dt>
                    <dd className="font-mono wrap-anywhere text-muted-foreground">
                      {showValue(row.value)}
                    </dd>
                  </div>
                ))}
            </dl>
          </GroupSection>
        ))}
      </div>
    );
  }

  return (
    <form
      className="grid gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) setOpen(true);
      }}
    >
      {lost
        .filter((key) => key !== toldKey)
        .map((key) => (
          <p key={key} role="alert" tabIndex={-1} ref={takeLostFocus} className="wrap-anywhere">
            {t('console.settings.conflict', { key })}
          </p>
        ))}
      {groups.map((group) => (
        <GroupSection key={group} group={group}>
          <div className="grid gap-4">
            {rows
              .filter((row) => row.group === group)
              .map((row) => (
                <SettingField
                  key={row.key}
                  row={row}
                  draft={
                    drafts[row.key]?.version === row.version
                      ? (drafts[row.key]?.draft ?? draftOf(row))
                      : draftOf(row)
                  }
                  onChange={(draft) => {
                    setLost((keys) => keys.filter((key) => key !== row.key));
                    setDrafts((all) => ({
                      ...all,
                      [row.key]: { draft, version: row.version, base: row.value },
                    }));
                  }}
                />
              ))}
          </div>
        </GroupSection>
      ))}
      <div>
        <Button type="submit" disabled={!valid}>
          {t('console.settings.review')}
        </Button>
      </div>
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title={t('console.settings.confirmTitle')}
        confirmLabel={t('console.settings.confirm')}
        pending={pending}
        consequence={
          <div className="grid gap-2">
            <ul className="grid gap-1">
              {edits.map(({ row, parsed }) => (
                <li key={row.key} className="flex flex-wrap gap-2">
                  <span className="font-medium wrap-anywhere">{row.key}</span>
                  <span className="font-mono wrap-anywhere">
                    {t('console.settings.diff', {
                      old: showValue(row.value),
                      new: parsed.issue === null ? showValue(parsed.value) : '',
                    })}
                  </span>
                </li>
              ))}
            </ul>
            {failure}
          </div>
        }
        onConfirm={(result) => {
          setLost([]);
          onSave(changes, result);
        }}
      />
    </form>
  );
}

/** JSON text with object keys sorted, so `{"b":1,"a":2}` equals what the database hands back for it. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

function GroupSection({ group, children }: { group: string; children: ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid max-w-3xl gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {t(`console.settings.group.${group}`, { defaultValue: group })}
      </h2>
      {children}
    </section>
  );
}

function SettingField({
  row,
  draft,
  onChange,
}: {
  row: SettingRow;
  draft: Draft;
  onChange: (draft: Draft) => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const hintId = `${id}-hint`;
  const alertId = `${id}-alert`;
  const parsed = parseDraft(row, draft);
  const schema = row.value_schema;
  const issue = parsed.issue;
  const unit = typeof schema['unit'] === 'string' ? schema['unit'] : null;
  const helpKey = SETTING_HELP.get(row.description_key ?? '');
  const help = helpKey !== undefined && i18n.exists(helpKey) ? t(helpKey) : null;
  const disabled = !row.editable;
  // The bounds show before a mistake (06 §8.2), on their own line.
  const bounds = [
    typeof schema['minimum'] === 'number'
      ? t('console.settings.issue.minimum', { bound: schema['minimum'] })
      : null,
    typeof schema['maximum'] === 'number'
      ? t('console.settings.issue.maximum', { bound: schema['maximum'] })
      : null,
  ]
    .filter((part) => part !== null)
    .join(' ');
  const boundsId = `${id}-bounds`;
  const described = bounds === '' ? hintId : `${hintId} ${boundsId}`;
  const message =
    issue === null
      ? null
      : issue.rule === 'minimum'
        ? t('console.settings.issue.minimum', { bound: issue.bound })
        : issue.rule === 'maximum'
          ? t('console.settings.issue.maximum', { bound: issue.bound })
          : t(`console.settings.issue.${issue.rule}`);
  const common = {
    id,
    disabled,
    'aria-invalid': issue !== null,
    'aria-describedby': issue === null ? described : `${described} ${alertId}`,
  } as const;

  let control;
  if (typeof draft === 'boolean') {
    control = (
      <input
        {...common}
        type="checkbox"
        className="size-6"
        checked={draft}
        onChange={(event) => onChange(event.target.checked)}
      />
    );
  } else if (Array.isArray(schema['enum'])) {
    control = (
      <select
        {...common}
        className="min-h-12 rounded-md border border-input bg-card px-3 text-sm"
        value={draft}
        onChange={(event) => onChange(event.target.value)}
      >
        {schema['enum']
          .filter((option): option is string => typeof option === 'string')
          .map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
      </select>
    );
  } else if (schema['type'] === 'integer' || schema['type'] === 'number') {
    control = (
      <Input
        {...common}
        type="number"
        inputMode="decimal"
        step={schema['type'] === 'integer' ? 1 : 'any'}
        value={draft}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else if (schema['type'] === 'array' || schema['type'] === 'object') {
    control = (
      <Textarea
        {...common}
        className="font-mono"
        spellCheck={false}
        value={draft}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else {
    control = (
      <Input {...common} value={draft} onChange={(event) => onChange(event.target.value)} />
    );
  }

  const isSwitch = typeof draft === 'boolean';
  return (
    <div className="grid gap-1">
      {isSwitch ? (
        <label
          htmlFor={id}
          className="flex min-h-12 w-fit cursor-pointer items-center gap-3 font-medium wrap-anywhere"
        >
          {control}
          {row.key}
        </label>
      ) : (
        <>
          <label htmlFor={id} className="font-medium wrap-anywhere">
            {row.key}
          </label>
          {control}
        </>
      )}
      <p id={hintId} className="text-sm text-muted-foreground">
        {[
          unit === null ? null : t(`console.settings.unit.${unit}`, { defaultValue: unit }),
          row.phase,
          help,
        ]
          .filter((part) => part !== null)
          .join(' · ')}
      </p>
      {bounds === '' ? null : (
        <p id={boundsId} className="text-sm text-muted-foreground">
          {bounds}
        </p>
      )}
      {message === null ? null : (
        <p id={alertId} role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
