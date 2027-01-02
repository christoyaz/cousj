// C07 /campuses/:id (design 06 §9.7): one campus from admin_list_campuses() (it carries every field the form needs),
// or an empty form for `new`. Saving, opening and closing all go through admin_upsert_campus with the `updated_at`
// read and a reason; a move of more than 500 m also needs the typed word MOVE. A new campus is created closed, so its
// point and outline are checked before a second save opens it. Admins write; a moderator reads. A save's
// answer becomes the version the form starts from; after a `version_conflict` the campus is read again (the edits are
// kept when that read fails). A newer version read in the background replaces an untouched form only: edits are kept,
// with a notice, and their save is refused by the server.
import {
  adminListCampuses,
  adminUpsertCampus,
  type CampusFields,
  type CampusRecord,
  type CampusRow,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DialogRefusal, isSignInRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { StatusBadge } from '../../components/StatusBadge';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { BackLink, DESTRUCTIVE_OUTLINE } from '../look';
import { CampusForm } from './CampusForm';
import { CampusTabs } from './CampusTabs';
import { GatesPanel } from './GatesPanel';
import { campusChanges, checkDraft, draftOf, emptyDraft, movedMetres } from './draft';
import { unanswered } from './lost';

const CALL_LIMIT_MS = 20_000;
const MOVE_LIMIT_M = 500;
// The typed word, the same in every language, as the design writes it.
const MOVE_WORD = 'MOVE';

class SaveFailed extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, unknown>,
  ) {
    super(code);
  }
}

type Action = 'save' | 'open' | 'close';

export function CampusDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  // A notice belongs to the campus it was said about, not to the next one this page shows.
  const [said, setSaid] = useState<{ id: string; kind: 'saved' | 'conflict' } | null>(null);
  const notice = said?.id === id ? said.kind : null;
  const create = id === 'new';
  const query = useQuery({
    queryKey: ['campuses'],
    queryFn: async ({ signal }) => unwrap(await adminListCampuses(client, signal)),
  });

  const campus = create ? null : query.data?.find((row) => row.id === id);
  let body;
  if (!create && query.data === undefined && query.isError) {
    const code =
      'code' in query.error && typeof query.error.code === 'string' ? query.error.code : 'unknown';
    body = <ErrorMessage code={code} reference={reference} />;
  } else if (!create && query.data === undefined) {
    body = <p role="status">{t('console.campuses.loading')}</p>;
  } else if (campus === undefined) {
    body =
      query.error !== null && 'code' in query.error && typeof query.error.code === 'string' ? (
        <ErrorMessage code={query.error.code} reference={reference} />
      ) : (
        <p role="alert" className="text-destructive">
          {t('console.campuses.missing')}
        </p>
      );
  } else {
    const editor = (
      <CampusEditor
        key={id}
        campus={campus}
        canEdit={staff?.admin === true}
        onNotice={(kind, about = id) => setSaid(kind === null ? null : { id: about, kind })}
      />
    );
    body =
      campus === null ? (
        editor
      ) : (
        <CampusTabs key={id} details={editor} gates={<GatesPanel campusId={campus.id} />} />
      );
  }
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <BackLink to="/campuses" label={t('console.campuses.back')} />
        <h1 className="text-2xl font-semibold">
          {create
            ? t('console.campuses.newTitle')
            : (campus?.short_name ?? t('console.campuses.title'))}
        </h1>
        {create || campus === null || campus === undefined ? null : (
          <StatusBadge
            tone={campus.active ? 'success' : 'neutral'}
            label={campus.active ? t('console.campuses.open') : t('console.campuses.closed')}
          />
        )}
      </div>
      {notice === 'saved' ? <p role="status">{t('console.campuses.saved')}</p> : null}
      {notice === 'conflict' ? <p role="alert">{t('console.campuses.conflict')}</p> : null}
      {query.data !== undefined && query.error !== null ? (
        <ErrorMessage
          code={
            'code' in query.error && typeof query.error.code === 'string'
              ? query.error.code
              : 'unknown'
          }
          reference={reference}
        />
      ) : null}
      {body}
    </div>
  );
}

function CampusEditor({
  campus,
  canEdit,
  onNotice,
}: {
  campus: CampusRow | null;
  canEdit: boolean;
  onNotice: (kind: 'saved' | 'conflict' | null, about?: string) => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // The version the edits started from: what a save compares with and names.
  const [base, setBase] = useState(campus);
  const [draft, setDraft] = useState(() => (campus === null ? emptyDraft() : draftOf(campus)));
  const [action, setAction] = useState<Action | null>(null);
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  const inFlight = useRef(false);
  const ids = useId();
  // A new campus sent with no answer: its code, and the campuses there were before it.
  const unsettled = useRef<{ code: unknown; known: Set<string> } | null>(null);
  const readCampuses = async () =>
    unwrap(await adminListCampuses(client, AbortSignal.timeout(CALL_LIMIT_MS)));
  const twinIn = (rows: CampusRow[]) =>
    rows.find(
      (row) => !unsettled.current?.known.has(row.id) && row.code === unsettled.current?.code,
    );
  // The code too: campusChanges leaves it out for a stored campus, where it cannot change.
  const holdsTheForm = (row: CampusRow) =>
    row.code === draft.code.trim() && Object.keys(campusChanges(row, draft)).length === 0;

  const startFrom = (row: CampusRow) => {
    setBase(row);
    setDraft(draftOf(row));
  };

  const save = useMutation({
    onMutate: ({ result }: { fields: CampusFields; result: ReasonResult }) =>
      setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async ({ fields, result }: { fields: CampusFields; result: ReasonResult }) => {
      let known = new Set<string>();
      if (base === null) {
        if (unsettled.current !== null) {
          const twin = twinIn(await readCampuses());
          if (twin !== undefined) {
            unsettled.current = null;
            if (holdsTheForm(twin)) return twin;
            throw new SaveFailed('maybe_saved', {});
          }
        }
        const rows =
          queryClient.getQueryData<CampusRow[]>(['campuses']) ??
          (await readCampuses().catch(() => []));
        known = new Set(rows.map((row) => row.id));
      }
      const answer = await adminUpsertCampus(
        client,
        {
          campus: fields,
          expectedUpdatedAt: base?.updated_at ?? null,
          reason: result.reason,
        },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) {
        if (base === null && unanswered(answer.error.code)) {
          unsettled.current = { code: fields.code, known };
        }
        throw new SaveFailed(answer.error.code, answer.error.params);
      }
      return answer.data;
    },
    onSuccess: async (saved: CampusRecord) => {
      setAction(null);
      onNotice('saved', saved.id);
      // The answer is the stored campus: it stands even if the read that follows fails.
      const counts = base ?? { trips_next_7d: 0, active_series: 0, open_pins: 0, active_gates: 0 };
      const row: CampusRow = { ...counts, ...saved };
      await queryClient.cancelQueries({ queryKey: ['campuses'] });
      queryClient.setQueryData<CampusRow[]>(['campuses'], (rows = []) =>
        rows.some((other) => other.id === row.id)
          ? rows.map((other) => (other.id === row.id ? row : other))
          : [...rows, row],
      );
      // Not awaited: the form is ready, and typing must not be undone when the read lands.
      void queryClient.invalidateQueries({ queryKey: ['campuses'] });
      if (base === null) await navigate(`/campuses/${row.id}`);
      else startFrom(row);
    },
    onError: async (error) => {
      // Refused for the sign-in: nothing was written, and a read refused the same way would leave the dialog.
      // The message is the code, whether the write was refused or the read a retry makes first.
      if (isSignInRefusal(error.message)) return;
      if (base === null && unsettled.current !== null) {
        try {
          await queryClient.refetchQueries({ queryKey: ['campuses'] }, { throwOnError: true });
        } catch {
          return; // the next try reads before it sends
        }
        const made = twinIn(queryClient.getQueryData<CampusRow[]>(['campuses']) ?? []);
        if (made === undefined || !holdsTheForm(made)) return;
        unsettled.current = null;
        setAction(null);
        onNotice('saved', made.id);
        await navigate(`/campuses/${made.id}`);
        return;
      }
      if (!(error instanceof SaveFailed) || error.code !== 'version_conflict') return;
      setAction(null);
      onNotice('conflict');
      try {
        await queryClient.refetchQueries({ queryKey: ['campuses'] }, { throwOnError: true });
      } catch {
        return; // the page shows the read's error, and the edits stay
      }
      const latest = queryClient
        .getQueryData<CampusRow[]>(['campuses'])
        ?.find((row) => row.id === base?.id);
      if (latest !== undefined) startFrom(latest);
    },
  });

  const invalid = Object.keys(checkDraft(draft, { create: base === null })).length > 0;
  const changes = invalid ? {} : campusChanges(base, draft);
  const moved = base !== null && movedMetres(base, draft) > MOVE_LIMIT_M;
  const dirty = base !== null && (invalid || Object.keys(changes).length > 0);
  // Later only: for a moment after our own save the page still holds the older row.
  const newer =
    campus !== null && base !== null && Date.parse(campus.updated_at) > Date.parse(base.updated_at);
  if (newer && !dirty && action === null && !save.isPending) startFrom(campus);
  // Why a button is off, or null when it works. The buttons are never natively disabled, which would drop the focus
  // they hold: they only look off (aria-disabled), say why, and `open` ignores them.
  const off = (next: Action): string | null => {
    if (save.isPending) return t('console.campuses.off.pending');
    if (next !== 'save') return dirty ? t('console.campuses.saveFirst') : null;
    if (invalid) return t('console.campuses.off.invalid');
    return Object.keys(changes).length === 0 ? t('console.campuses.off.nothing') : null;
  };
  const open = (next: Action) => {
    if (off(next) !== null) return;
    save.reset();
    onNotice(null);
    setAction(next);
  };
  const confirm = (result: ReasonResult) => {
    if (inFlight.current || action === null) return;
    const fields: CampusFields =
      action === 'save' ? changes : { id: base?.id ?? '', active: action === 'open' };
    inFlight.current = true;
    save.mutate(
      { fields, result },
      {
        onSettled: () => {
          inFlight.current = false;
        },
      },
    );
  };

  let refusal = null;
  if (save.error !== null) {
    const failed = save.error instanceof SaveFailed ? save.error : null;
    const count = (key: string) =>
      typeof failed?.params[key] === 'number' ? failed.params[key] : 0;
    refusal =
      failed?.code === 'maybe_saved' ? (
        <p role="alert" className="text-destructive">
          {t('console.campuses.maybeSaved')}
        </p>
      ) : failed?.code === 'campus_in_use' ? (
        <p role="alert" className="text-destructive">
          {t('console.campuses.inUse', {
            trips: count('trips'),
            series: count('series'),
            pins: count('pins'),
          })}
        </p>
      ) : (
        <DialogRefusal
          code={failed?.code ?? (save.error instanceof ReadFailure ? save.error.code : 'unknown')}
          reference={reference}
        />
      );
  }

  const actions: { next: Action; label: string; variant: 'default' | 'outline' }[] = [
    {
      next: 'save',
      label: campus === null ? t('console.campuses.create') : t('console.campuses.save'),
      variant: 'default',
    },
  ];
  if (campus !== null) {
    actions.push({
      next: campus.active ? 'close' : 'open',
      label: campus.active ? t('console.campuses.closeAction') : t('console.campuses.openAction'),
      variant: 'outline',
    });
  }
  const moving = action === 'save' && moved;
  const title =
    action === 'open'
      ? t('console.campuses.openAction')
      : action === 'close'
        ? t('console.campuses.closeAction')
        : t('console.campuses.saveAction');
  return (
    <div className="grid gap-6">
      {newer && dirty && !save.isPending ? (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <span>{t('console.campuses.stale')}</span>
          <Button variant="outline" onClick={() => startFrom(campus)}>
            {t('console.campuses.loadLatest')}
          </Button>
        </div>
      ) : null}
      <CampusForm
        campus={campus}
        draft={draft}
        onChange={setDraft}
        canEdit={canEdit && !save.isPending}
      />
      {canEdit ? (
        <div className="flex flex-wrap items-start gap-6">
          {actions.map(({ next, label, variant }) => {
            const reason = off(next);
            const reasonId = `${ids}-${next}`;
            return (
              <div key={next === 'save' ? 'save' : 'active'} className="grid gap-1">
                <Button
                  variant={variant}
                  className={`aria-disabled:opacity-50 ${next === 'close' ? DESTRUCTIVE_OUTLINE : ''}`}
                  aria-disabled={reason !== null}
                  aria-describedby={reason === null ? undefined : reasonId}
                  onClick={() => open(next)}
                >
                  {label}
                </Button>
                {reason === null ? null : (
                  <p id={reasonId} className="text-sm text-muted-foreground">
                    {reason}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : null}
      <ReasonDialog
        open={action !== null}
        onOpenChange={(next) => {
          if (!next) setAction(null);
        }}
        title={title}
        confirmLabel={title}
        confirmWord={moving ? MOVE_WORD : undefined}
        destructive={action === 'close'}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            {moving ? <p>{t('console.campuses.moveWarning')}</p> : null}
            {action === 'close' ? <p>{t('console.campuses.closeWarning')}</p> : null}
            {action === 'open' ? <p>{t('console.campuses.openWarning')}</p> : null}
            {action === 'save' && campus === null ? (
              <p>{t('console.campuses.createWarning')}</p>
            ) : null}
            {refusal}
          </div>
        }
        onConfirm={confirm}
      />
    </div>
  );
}
