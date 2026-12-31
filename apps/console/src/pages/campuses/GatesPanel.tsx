// C07 /campuses/:id, "Gates and pickup points" (design 06 §9.7, Places): the campus's gates from admin_list_places(),
// closed ones too. Admins add and edit a gate (admin_upsert_place, with the `updated_at` read) and close or open it
// (admin_set_place_active); each takes a reason, and a gate is never deleted, since trips name it. A moderator reads.
// The server checks every rule, the 1,000 m limit from the campus point included. A button that opens a dialog is
// never natively disabled (it would drop the focus the dialog hands back): it looks off, says why and does nothing.
import {
  adminListPlaces,
  adminSetPlaceActive,
  adminUpsertPlace,
  type PlaceFields,
  type PlaceRow,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { StatusBadge } from '../../components/StatusBadge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { DESTRUCTIVE_OUTLINE } from '../look';
import { checkGate, DISTRICTS, emptyGate, gateChanges, gateOf, type GateDraft } from './gate-draft';
import { unanswered } from './lost';

const CALL_LIMIT_MS = 20_000;

class SaveFailed extends Error {}

/** What the dialog will do: save the form, or close or open one gate. */
type Action = { kind: 'save'; fields: PlaceFields } | { kind: 'active'; gate: PlaceRow };
/** The form: a new gate (null), or one being edited as it was when the edit began. */
type Editing = { gate: PlaceRow | null; draft: GateDraft };

const sameFields = (a: PlaceRow, b: PlaceRow) =>
  JSON.stringify(gateOf(a)) === JSON.stringify(gateOf(b));

export function GatesPanel({ campusId }: { campusId: string }) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const staff = useStaff();
  const admin = staff?.admin === true;
  const ids = useId();
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [editing, setEditing] = useState<Editing | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState<
    'saved' | 'conflict' | 'alreadyOpen' | 'alreadyClosed' | null
  >(null);
  // A new gate sent with no answer: its name, and the gates there were before it. Kept across forms, since a new
  // gate carries no request id and only reading the list can settle it.
  const unsettled = useRef<{ name: unknown; known: Set<string> } | null>(null);
  const inFlight = useRef(false);
  const queryKey = ['places', campusId];
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      unwrap(await adminListPlaces(client, { campusId, kind: 'campus_gate' }, signal)),
  });

  // A gate of the unsettled name that was not there before it was sent may be that one. It is called saved only when
  // it also holds everything the form does.
  const readGates = async () =>
    unwrap(
      await adminListPlaces(
        client,
        { campusId, kind: 'campus_gate' },
        AbortSignal.timeout(CALL_LIMIT_MS),
      ),
    );
  const twinIn = (rows: PlaceRow[]) =>
    rows.find(
      (row) => !unsettled.current?.known.has(row.id) && row.name === unsettled.current?.name,
    );
  const holdsTheForm = (row: PlaceRow) =>
    editing !== null && Object.keys(gateChanges(campusId, row, editing.draft)).length === 0;

  const save = useMutation({
    onMutate: ({ result }: { target: Action; result: ReasonResult }) =>
      setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async ({ target, result }: { target: Action; result: ReasonResult }) => {
      const added = target.kind === 'save' && editing?.gate == null ? target.fields : null;
      let known = new Set<string>();
      if (added !== null) {
        if (unsettled.current !== null) {
          const twin = twinIn(await readGates());
          unsettled.current = null;
          if (twin !== undefined && holdsTheForm(twin)) return twin;
          // Said once: saving again after this adds a second gate on purpose.
          if (twin !== undefined) throw new SaveFailed('maybe_saved');
        }
        // Never read and still unreadable: any gate of this name then counts as possibly ours.
        const rows = query.data ?? (await readGates().catch(() => []));
        known = new Set(rows.map((row) => row.id));
      }
      const signal = AbortSignal.timeout(CALL_LIMIT_MS);
      const answer =
        target.kind === 'save'
          ? await adminUpsertPlace(
              client,
              {
                place: target.fields,
                expectedUpdatedAt: editing?.gate?.updated_at ?? null,
                reason: result.reason,
              },
              signal,
            )
          : await adminSetPlaceActive(
              client,
              { placeId: target.gate.id, active: !target.gate.active, reason: result.reason },
              signal,
            );
      if (answer.error !== null) {
        if (added !== null && unanswered(answer.error.code)) {
          unsettled.current = { name: added.name, known };
        }
        throw new SaveFailed(answer.error.code);
      }
      return answer.data;
    },
    onSuccess: async (row, { target }) => {
      setAction(null);
      if (target.kind === 'save') setEditing(null);
      // Our own close or open moved the version of a gate being edited: the edit follows it, unless the answer also
      // carries someone else's change to its fields (that call names no version), when its save must be refused.
      else if (editing?.gate?.id === row.id && sameFields(editing.gate, row)) {
        setEditing({ ...editing, gate: row });
      }
      setNotice('saved');
      // The answer is the stored gate: it stands even if the read that follows fails.
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<PlaceRow[]>(queryKey, (rows) => {
        // Never read: one answer is not the list.
        if (rows === undefined) return rows;
        return rows.some((other) => other.id === row.id)
          ? rows.map((other) => (other.id === row.id ? row : other))
          : [...rows, row];
      });
      void queryClient.invalidateQueries({ queryKey });
      // The campus list counts its open gates.
      void queryClient.invalidateQueries({ queryKey: ['campuses'] });
    },
    onError: async (error, { target }) => {
      // Refused for the sign-in: nothing was written, and a read refused the same way would leave the dialog.
      if (isSignInRefusal(error.message)) return;
      if (error.message === 'version_conflict') {
        setAction(null);
        setEditing(null);
        setNotice('conflict');
      }
      // A refusal may mean the gate changed under us, and a save whose answer was lost may have been made: read the
      // gates again, whatever failed, before anyone tries once more.
      await queryClient.invalidateQueries({ queryKey });
      const rows = queryClient.getQueryData<PlaceRow[]>(queryKey) ?? [];
      if (target.kind === 'save') {
        if (editing?.gate != null) return;
        const twin = unsettled.current === null ? undefined : twinIn(rows);
        if (twin === undefined || !holdsTheForm(twin)) return;
        unsettled.current = null;
        setAction(null);
        setEditing(null);
        setNotice('saved');
        void queryClient.invalidateQueries({ queryKey: ['campuses'] });
        return;
      }
      // Someone else, or our own unanswered call, already did it: nothing is left to confirm.
      const latest = rows.find((row) => row.id === target.gate.id);
      if (latest !== undefined && latest.active !== target.gate.active) {
        setAction(null);
        // As after our own answered close or open: an edit of this gate follows its new version.
        if (editing?.gate?.id === latest.id && sameFields(editing.gate, latest)) {
          setEditing({ ...editing, gate: latest });
        }
        setNotice(latest.active ? 'alreadyOpen' : 'alreadyClosed');
        void queryClient.invalidateQueries({ queryKey: ['campuses'] });
      }
    },
  });

  // Focus follows the form: into its first field when it opens, and back to the button that opened it when it goes
  // (that button is drawn again only then). After the dialog's own focus return, which finds its opener gone.
  const formId = editing === null ? null : (editing.gate?.id ?? 'new');
  const lastForm = useRef<string | null>(null);
  useEffect(() => {
    const before = lastForm.current;
    lastForm.current = formId;
    if (formId === before) return;
    if (formId !== null) {
      document.getElementById(`${ids}-field-name`)?.focus();
      return;
    }
    const timer = setTimeout(
      () => document.getElementById(`${ids}-${before ?? 'new'}`)?.focus(),
      0,
    );
    return () => clearTimeout(timer);
  }, [formId, ids]);

  const open = (next: Action) => {
    if (save.isPending) return;
    save.reset();
    setNotice(null);
    setAction(next);
  };
  const edit = (next: Editing | null) => {
    setNotice(null);
    setEditing(next);
  };
  const confirm = (result: ReasonResult) => {
    if (inFlight.current || action === null) return;
    inFlight.current = true;
    save.mutate(
      { target: action, result },
      {
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  };

  const errorCode =
    query.error !== null && 'code' in query.error && typeof query.error.code === 'string'
      ? query.error.code
      : 'unknown';
  const bad = editing === null ? {} : checkGate(editing.draft);
  const invalid = Object.keys(bad).length > 0;
  // An empty new form is not a list of mistakes: a field is flagged once it holds something or had a value.
  const marked =
    editing !== null &&
    (Object.keys(bad) as (keyof GateDraft)[]).some(
      (field) => editing.gate !== null || editing.draft[field] !== '',
    );
  const changes =
    editing === null || invalid ? {} : gateChanges(campusId, editing.gate, editing.draft);
  const off = save.isPending
    ? t('console.campuses.off.pending')
    : invalid
      ? marked
        ? t('console.campuses.off.invalid')
        : t('console.campuses.gates.incomplete')
      : Object.keys(changes).length === 0
        ? t('console.campuses.off.nothing')
        : null;
  const title =
    action?.kind === 'active'
      ? action.gate.active
        ? t('console.campuses.gates.closeAction')
        : t('console.campuses.gates.openAction')
      : t('console.campuses.gates.save');

  return (
    <div className="grid gap-4">
      {notice === 'saved' ? <p role="status">{t('console.campuses.gates.saved')}</p> : null}
      {notice === 'conflict' ? <p role="alert">{t('console.campuses.gates.conflict')}</p> : null}
      {notice === 'alreadyOpen' || notice === 'alreadyClosed' ? (
        <p role="status">{t(`console.campuses.gates.${notice}`)}</p>
      ) : null}
      {query.error !== null ? <ErrorMessage code={errorCode} reference={reference} /> : null}
      {query.data === undefined ? (
        query.isError ? null : (
          <p role="status">{t('console.campuses.gates.loading')}</p>
        )
      ) : query.data.length === 0 ? (
        <p>{t('console.campuses.gates.empty')}</p>
      ) : (
        <GateTable
          gates={query.data}
          idPrefix={ids}
          admin={admin}
          onEdit={(gate) => edit({ gate, draft: gateOf(gate) })}
          onActive={(gate) => open({ kind: 'active', gate })}
        />
      )}
      {!admin ? null : editing === null ? (
        <Button
          id={`${ids}-new`}
          className="justify-self-start"
          onClick={() => edit({ gate: null, draft: emptyGate() })}
        >
          {t('console.campuses.gates.add')}
        </Button>
      ) : (
        <div className="grid max-w-2xl gap-4 rounded-lg bg-card p-4 shadow-card sm:grid-cols-2 sm:items-start">
          <GateFields
            idPrefix={ids}
            draft={editing.draft}
            existing={editing.gate !== null}
            onChange={(draft) => setEditing({ ...editing, draft })}
          />
          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <Button
              className="aria-disabled:opacity-50"
              aria-disabled={off !== null}
              aria-describedby={off === null ? undefined : `${ids}-off`}
              onClick={() => {
                if (off === null) open({ kind: 'save', fields: changes });
              }}
            >
              {t('console.campuses.gates.save')}
            </Button>
            <Button variant="outline" onClick={() => edit(null)}>
              {t('console.campuses.gates.cancel')}
            </Button>
          </div>
          {off === null ? null : (
            <p id={`${ids}-off`} className="text-sm text-muted-foreground sm:col-span-2">
              {off}
            </p>
          )}
        </div>
      )}
      <ReasonDialog
        open={action !== null}
        onOpenChange={(next) => {
          if (!next) setAction(null);
        }}
        title={title}
        confirmLabel={title}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            {action?.kind === 'active' ? <p>{action.gate.name}</p> : null}
            {save.error === null ? null : save.error.message === 'maybe_saved' ? (
              <p role="alert" className="text-destructive">
                {t('console.campuses.gates.maybeSaved')}
              </p>
            ) : (
              <DialogRefusal
                code={
                  save.error instanceof SaveFailed
                    ? save.error.message
                    : save.error instanceof ReadFailure
                      ? save.error.code
                      : 'unknown'
                }
                reference={reference}
              />
            )}
          </div>
        }
        onConfirm={confirm}
      />
    </div>
  );
}

const COLUMNS = ['name', 'locality', 'district', 'point', 'state'] as const;

function GateTable({
  gates,
  admin,
  idPrefix,
  onEdit,
  onActive,
}: {
  gates: PlaceRow[];
  admin: boolean;
  idPrefix: string;
  onEdit: (gate: PlaceRow) => void;
  onActive: (gate: PlaceRow) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="overflow-x-auto rounded-lg bg-card shadow-card">
      <table className="w-full border-collapse text-start text-sm">
        <caption className="sr-only">{t('console.campuses.gates.caption')}</caption>
        <thead>
          <tr className="border-b border-border bg-page text-xs text-muted-foreground">
            {COLUMNS.map((column) => (
              <th key={column} scope="col" className="px-3 py-2 text-start">
                {t(`console.campuses.gates.col.${column}`)}
              </th>
            ))}
            {admin ? (
              <th scope="col" className="px-3 py-2 text-start">
                {t('console.campuses.gates.col.actions')}
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {gates.map((gate) => (
            <tr key={gate.id} className="border-b border-border align-top">
              <th scope="row" className="px-3 py-2 text-start font-medium">
                {gate.name}
              </th>
              <td className="px-3 py-2">{gate.locality}</td>
              <td className="px-3 py-2">{gate.district}</td>
              <td className="px-3 py-2">{[...gate.location.coordinates].reverse().join(', ')}</td>
              <td className="px-3 py-2">
                <StatusBadge
                  tone={gate.active ? 'success' : 'neutral'}
                  label={gate.active ? t('console.campuses.open') : t('console.campuses.closed')}
                />
              </td>
              {admin ? (
                <td className="flex flex-wrap gap-2 px-3 py-2">
                  <Button
                    id={`${idPrefix}-${gate.id}`}
                    variant="outline"
                    aria-label={t('console.campuses.gates.edit', { name: gate.name })}
                    onClick={() => onEdit(gate)}
                  >
                    {t('console.campuses.gates.editShort')}
                  </Button>
                  <Button
                    variant="outline"
                    className={gate.active ? DESTRUCTIVE_OUTLINE : undefined}
                    aria-label={
                      gate.active
                        ? t('console.campuses.gates.close', { name: gate.name })
                        : t('console.campuses.gates.open', { name: gate.name })
                    }
                    onClick={() => onActive(gate)}
                  >
                    {gate.active
                      ? t('console.campuses.gates.closeShort')
                      : t('console.campuses.gates.openShort')}
                  </Button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function GateFields({
  idPrefix,
  draft,
  existing,
  onChange,
}: {
  idPrefix: string;
  draft: GateDraft;
  existing: boolean;
  onChange: (draft: GateDraft) => void;
}) {
  const { t } = useTranslation();
  const bad = checkGate(draft);
  const flagged = (field: keyof GateDraft) =>
    bad[field] === true && (existing || draft[field] !== '');
  const marks = (field: keyof GateDraft) => ({
    'aria-invalid': flagged(field),
    'aria-describedby': flagged(field) ? `${idPrefix}-problem-${field}` : undefined,
  });
  // Outside the label, so it is read as the field's description and not as part of its name.
  const problem = (field: keyof GateDraft) =>
    flagged(field) ? (
      <span id={`${idPrefix}-problem-${field}`} className="text-sm text-destructive">
        {t(`console.campuses.gates.problem.${field}`)}
      </span>
    ) : null;
  return (
    <>
      {(['name', 'locality', 'latitude', 'longitude'] as const).map((field) => (
        <div key={field} className="grid gap-1">
          <label className="grid gap-1 text-sm font-medium">
            {t(`console.campuses.gates.field.${field}`)}
            <Input
              id={`${idPrefix}-field-${field}`}
              value={draft[field]}
              autoComplete="off"
              {...marks(field)}
              onChange={(event) => onChange({ ...draft, [field]: event.target.value })}
            />
          </label>
          {problem(field)}
        </div>
      ))}
      <div className="grid gap-1">
        <label className="grid gap-1 text-sm font-medium">
          {t('console.campuses.gates.field.district')}
          <select
            className="min-h-12 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
            value={draft.district}
            {...marks('district')}
            onChange={(event) => onChange({ ...draft, district: event.target.value })}
          >
            <option value="">{t('console.campuses.gates.chooseDistrict')}</option>
            {DISTRICTS.map((district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ))}
          </select>
        </label>
        {problem('district')}
      </div>
    </>
  );
}
