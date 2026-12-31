// The C07 campus form (design 06 §9.7): the fields as text (draft.ts holds the rules and what a save sends), the
// outline pasted, uploaded or cleared ("use a circle"), and a link to the point on OpenStreetMap (no map picker).
// Read-only when the caller may not write: the server decides, this only offers the controls.
import type { CampusRow } from '@cousj/api-client';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../components/ui/Button';
import { Input, Textarea } from '../../components/ui/Field';
import { CampusMapPreview } from './CampusMapPreview';
import { checkDraft, outlineOf, pointOf, type CampusDraft, type DraftField } from './draft';

const LINE_FIELDS = [
  'name',
  'shortName',
  'code',
  'aliases',
  'address',
  'latitude',
  'longitude',
  'sort',
] as const;
// These take the whole width; the others stand two by two (design C07).
const WIDE = new Set<string>(['name', 'aliases', 'address', 'sort']);

export function CampusForm({
  campus,
  draft,
  onChange,
  canEdit,
}: {
  /** null for a new campus. */
  campus: CampusRow | null;
  draft: CampusDraft;
  /** Takes an update, so a file read late never undoes what was typed meanwhile. */
  onChange: (update: (current: CampusDraft) => CampusDraft) => void;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const id = useId();
  const bad = checkDraft(draft, { create: campus === null });
  // An empty new form is not a list of mistakes: a field is flagged once it holds something or had a value.
  const flagged = (name: DraftField) =>
    bad[name] === true && (campus !== null || draft[name] !== '');
  const set = (name: DraftField, value: string) =>
    onChange((current) => ({ ...current, [name]: value }));
  const latitude = Number(draft.latitude);
  const longitude = Number(draft.longitude);
  const mappable = bad.latitude !== true && bad.longitude !== true;
  const describe = (name: DraftField) => ({
    'aria-invalid': flagged(name),
    'aria-describedby': flagged(name) ? `${id}-${name}` : undefined,
  });
  const problem = (name: DraftField) =>
    flagged(name) ? (
      <span id={`${id}-${name}`} className="text-sm text-destructive">
        {t(`console.campuses.problem.${name}`)}
      </span>
    ) : null;

  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="grid max-w-2xl flex-1 basis-96 content-start gap-4 rounded-lg bg-card p-4 shadow-card sm:grid-cols-2">
        {LINE_FIELDS.map((name) => (
          <div
            key={name}
            className={`grid content-start gap-1 ${WIDE.has(name) ? 'sm:col-span-2' : ''}`}
          >
            <label className="grid gap-1 text-sm font-medium">
              {t(`console.campuses.field.${name}`)}
              <Input
                value={draft[name]}
                readOnly={!canEdit || (name === 'code' && campus !== null)}
                onChange={(event) => set(name, event.target.value)}
                autoComplete="off"
                {...describe(name)}
              />
            </label>
            {problem(name)}
          </div>
        ))}
        {mappable ? (
          <a
            className="inline-flex min-h-12 items-center underline sm:col-span-2"
            href={`https://www.openstreetmap.org/?mlat=${String(latitude)}&mlon=${String(longitude)}#map=18/${String(latitude)}/${String(longitude)}`}
            target="_blank"
            rel="noreferrer"
          >
            {t('console.campuses.viewOnMap')}
          </a>
        ) : null}
        <div className="grid gap-1 sm:col-span-2">
          <label className="grid gap-1 text-sm font-medium">
            {t('console.campuses.field.outline')}
            <Textarea
              value={draft.outline}
              readOnly={!canEdit}
              onChange={(event) => set('outline', event.target.value)}
              spellCheck={false}
              {...describe('outline')}
            />
          </label>
          {problem('outline')}
          <p className="text-sm text-muted-foreground">{t('console.campuses.outlineHint')}</p>
          {canEdit ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="grid min-w-0 grid-cols-1 gap-1 text-sm font-medium">
                {t('console.campuses.upload')}
                <input
                  type="file"
                  accept=".geojson,.json,application/geo+json,application/json"
                  className="min-h-12 w-full max-w-full"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file !== undefined) void file.text().then((text) => set('outline', text));
                  }}
                />
              </label>
              <Button variant="outline" onClick={() => set('outline', '')}>
                {t('console.campuses.useCircle')}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <CampusMapPreview point={pointOf(draft)} outline={outlineOf(draft.outline)} />
    </div>
  );
}
