// The reference data group of C10 (design 06 §9.9, §10): the faculties members may pick and the versions of the
// legal texts, for admins only. A faculty save sends only what changed. Publishing is final and a new version is the
// only correction, so it asks for a reason, and for a charter or privacy notice, which makes every member (the admin
// too) accept again, a typed word. The server checks every rule again.
import {
  adminListFaculties,
  adminListLegalVersions,
  adminPublishLegal,
  adminUpsertFaculty,
  type AdminFaculty,
  type FacultyFields,
  type FacultyKind,
} from '@cousj/api-client';
import { FACULTY_KINDS, LEGAL_DOCUMENT_KINDS, type LegalDocumentKind } from '@cousj/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { takeLostFocus } from '../../components/focus';
import { ReasonDialog } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { Input, Textarea } from '../../components/ui/Field';
import { unanswered } from '../campuses/lost';
import { CARD, CELL, HEAD_ROW, TABLE_CARD } from '../look';

const CALL_LIMIT_MS = 15_000;
// A version is <prefix>@v<number>, the prefix fixed by the kind (the server refuses any other).
const VERSION_PREFIX: Record<LegalDocumentKind, string> = {
  charter: 'charter',
  privacy_notice: 'privacy',
  live_location_notice: 'live_location',
  wallet_terms: 'wallet_terms',
  licences: 'licences',
};
// What the server says about a refused field that the generic sentence would not.
const RULES = ['draft', 'duplicate', 'format', 'newer_published', 'no_change'] as const;

class Refused extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, unknown>,
  ) {
    super(code);
  }
}

interface Draft {
  code: string;
  name: string;
  kind: FacultyKind;
  active: boolean;
  sort: string;
}

const NEW_FACULTY: Draft = { code: '', name: '', kind: 'faculty', active: true, sort: '0' };

/** The keys a save must carry: all of a new faculty, else only those that differ. */
function changes(draft: Draft, old: AdminFaculty | null): FacultyFields {
  const next = { ...draft, name: draft.name.trim(), sort: Number(draft.sort) };
  const fields: FacultyFields = { code: next.code };
  if (old === null || next.name !== old.name) fields.name = next.name;
  if (old === null || next.kind !== old.kind) fields.kind = next.kind;
  if (old === null || next.active !== old.active) fields.active = next.active;
  if (old === null || next.sort !== old.sort) fields.sort = next.sort;
  return fields;
}

export function ReferenceData() {
  const staff = useStaff();
  return staff?.admin === true ? <ReferenceDataForAdmin /> : null;
}

function ReferenceDataForAdmin() {
  const { t } = useTranslation();
  return (
    <section className="grid gap-6" aria-labelledby="reference-data">
      <h2 id="reference-data" className="text-xl font-semibold">
        {t('console.reference.title')}
      </h2>
      <Faculties />
      <LegalTexts />
    </section>
  );
}

const codeOf = (error: unknown) =>
  error instanceof Refused || error instanceof ReadFailure ? error.code : 'unknown';

/** A refusal, on the page or (with the way on when it is about the sign-in) inside its dialog. */
function Refusal({ error, inDialog = false }: { error: unknown; inDialog?: boolean }) {
  const { t } = useTranslation();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const rule = error instanceof Refused ? error.params['rule'] : undefined;
  const known = RULES.find((r) => r === rule);
  const Sentence = inDialog ? DialogRefusal : ErrorMessage;
  return known === undefined ? (
    <Sentence code={codeOf(error)} reference={reference} />
  ) : (
    <p role="alert">{t(`console.reference.rule.${known}`)}</p>
  );
}

function Faculties() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ old: AdminFaculty | null; draft: Draft } | null>(null);
  const [asking, setAsking] = useState(false);
  // True from the click to the answer: the mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);
  const release = () => {
    inFlight.current = false;
  };

  const query = useQuery({
    queryKey: ['faculties'],
    queryFn: async ({ signal }) => unwrap(await adminListFaculties(client, signal)),
  });
  const save = useMutation({
    mutationFn: async (input: { faculty: FacultyFields; reason: string }) => {
      const answer = await adminUpsertFaculty(client, input, AbortSignal.timeout(CALL_LIMIT_MS));
      if (answer.error !== null) throw new Refused(answer.error.code, answer.error.params);
      return answer.data;
    },
    // A refusal keeps the dialog, so what was typed is not lost (06 §4.2).
    onSuccess: async () => {
      release();
      setAsking(false);
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['faculties'] });
    },
    onError: async (error) => {
      release();
      if (unanswered(codeOf(error)))
        await queryClient.invalidateQueries({ queryKey: ['faculties'] });
    },
  });

  const open = (old: AdminFaculty | null) => {
    save.reset();
    setEditing({
      old,
      draft: old === null ? NEW_FACULTY : { ...old, sort: String(old.sort) },
    });
  };
  const set = (patch: Partial<Draft>) =>
    setEditing((now) => (now === null ? null : { ...now, draft: { ...now.draft, ...patch } }));
  const fields = editing === null ? null : changes(editing.draft, editing.old);
  // A new faculty must not take the code of one that exists: the server would change that one instead.
  const taken =
    editing !== null &&
    editing.old === null &&
    (query.data ?? []).some((row) => row.code === editing.draft.code);
  const ready =
    editing !== null &&
    query.data !== undefined &&
    !taken &&
    editing.draft.code !== '' &&
    editing.draft.name.trim() !== '' &&
    /^\d{1,4}$/.test(editing.draft.sort) &&
    Object.keys(fields ?? {}).length > 1;

  return (
    <div className="grid gap-3">
      <h3 className="font-semibold">{t('console.reference.faculties')}</h3>
      {query.isError ? <Refusal error={query.error} /> : null}
      {query.data === undefined ? (
        query.isError ? null : (
          <p role="status">{t('console.settings.loading')}</p>
        )
      ) : (
        <div className={TABLE_CARD}>
          <table className="w-full text-start text-sm">
            <caption className="sr-only">{t('console.reference.faculties')}</caption>
            <thead>
              <tr className={HEAD_ROW}>
                {(['code', 'name', 'kind', 'offered', 'sort', 'actions'] as const).map((column) => (
                  <th key={column} scope="col" className={`${CELL} text-start`}>
                    {t(`console.reference.column.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data.map((row) => (
                <tr key={row.code} className="border-t border-border">
                  <td className={CELL}>{row.code}</td>
                  <td className={CELL}>{row.name}</td>
                  <td className={CELL}>{t(`console.reference.kind.${row.kind}`)}</td>
                  <td className={CELL}>
                    {row.active ? t('console.reference.yes') : t('console.reference.no')}
                  </td>
                  <td className={CELL}>{row.sort}</td>
                  <td className={CELL}>
                    <Button variant="outline" disabled={editing !== null} onClick={() => open(row)}>
                      {t('console.reference.edit', { code: row.code })}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing === null ? (
        <div>
          <Button variant="outline" onClick={() => open(null)}>
            {t('console.reference.add')}
          </Button>
        </div>
      ) : (
        <form
          className={`grid gap-3 md:grid-cols-2 ${CARD}`}
          onSubmit={(event) => {
            event.preventDefault();
            if (ready) {
              save.reset();
              setAsking(true);
            }
          }}
        >
          <label className="grid gap-1 text-sm font-medium">
            {t('console.reference.column.code')}
            <Input
              value={editing.draft.code}
              readOnly={editing.old !== null}
              onChange={(event) => set({ code: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.reference.column.name')}
            <Input
              value={editing.draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.reference.column.kind')}
            <select
              className="min-h-12 rounded-md border border-input bg-card px-3"
              value={editing.draft.kind}
              onChange={(event) => set({ kind: event.target.value as FacultyKind })}
            >
              {FACULTY_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`console.reference.kind.${kind}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-medium">
            {t('console.reference.column.sort')}
            <Input
              inputMode="numeric"
              value={editing.draft.sort}
              onChange={(event) => set({ sort: event.target.value })}
            />
          </label>
          <label className="flex min-h-12 items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              className="size-5"
              checked={editing.draft.active}
              onChange={(event) => set({ active: event.target.checked })}
            />
            {t('console.reference.column.offered')}
          </label>
          {taken ? (
            <p role="alert" className="text-sm text-destructive md:col-span-2">
              {t('console.reference.taken')}
            </p>
          ) : null}
          <div className="flex gap-2 md:col-span-2">
            <Button type="submit" disabled={!ready}>
              {t('console.reference.saveFaculty')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                save.reset();
                setEditing(null);
              }}
            >
              {t('console.reason.cancel')}
            </Button>
          </div>
        </form>
      )}
      {save.isSuccess && editing === null ? (
        <p ref={takeLostFocus} tabIndex={-1} role="status">
          {t('console.reference.facultySaved')}
        </p>
      ) : null}
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('console.reference.saveFaculty')}
        confirmLabel={t('console.reference.saveFaculty')}
        pending={save.isPending}
        consequence={save.isError ? <Refusal error={save.error} inDialog /> : undefined}
        onConfirm={(result) => {
          if (inFlight.current || fields === null) return;
          inFlight.current = true;
          save.mutate({ faculty: fields, reason: result.reason });
        }}
      />
    </div>
  );
}

const EMPTY = { version: '', title: '', body: '' };

function LegalTexts() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<LegalDocumentKind>('charter');
  const [text, setText] = useState(EMPTY);
  const [asking, setAsking] = useState(false);
  // True from the click to the answer, as above.
  const inFlight = useRef(false);
  const release = () => {
    inFlight.current = false;
  };
  // A charter or privacy notice: every member accepts again, the admin too (02 §5.2).
  const reaccept = kind === 'charter' || kind === 'privacy_notice';
  // A new live location notice stops trip publishing until each driver accepts it.
  const drivers = kind === 'live_location_notice';

  const query = useQuery({
    queryKey: ['legal-versions'],
    queryFn: async ({ signal }) => unwrap(await adminListLegalVersions(client, signal)),
  });
  const publish = useMutation({
    mutationFn: async (reason: string) => {
      const answer = await adminPublishLegal(
        client,
        { kind, ...text, title: text.title.trim(), version: text.version.trim(), reason },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new Refused(answer.error.code, answer.error.params);
      return answer.data;
    },
    onSuccess: async () => {
      release();
      setAsking(false);
      setText(EMPTY);
      await queryClient.invalidateQueries({ queryKey: ['legal-versions'] });
    },
    // With no answer the text may be published: the list is read again, since a higher version number would make
    // every member accept twice.
    onError: async (error) => {
      release();
      if (unanswered(codeOf(error)))
        await queryClient.invalidateQueries({ queryKey: ['legal-versions'] });
    },
  });
  const lost =
    publish.isError && unanswered(codeOf(publish.error)) ? (
      <p role="alert">{t('console.reference.maybePublished')}</p>
    ) : null;
  const ready = text.version !== '' && text.title.trim() !== '' && text.body.trim() !== '';
  const set = (patch: Partial<typeof EMPTY>) => {
    if (publish.isSuccess) publish.reset();
    setText((now) => ({ ...now, ...patch }));
  };

  return (
    <div className="grid gap-3">
      <h3 className="font-semibold">{t('console.reference.legal')}</h3>
      {query.isError ? <Refusal error={query.error} /> : null}
      {query.data === undefined ? (
        query.isError ? null : (
          <p role="status">{t('console.settings.loading')}</p>
        )
      ) : (
        <div className={TABLE_CARD}>
          <table className="w-full text-start text-sm">
            <caption className="sr-only">{t('console.reference.legal')}</caption>
            <thead>
              <tr className={HEAD_ROW}>
                {(['text', 'version', 'title', 'published'] as const).map((column) => (
                  <th key={column} scope="col" className={`${CELL} text-start`}>
                    {t(`console.reference.column.${column}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {query.data.map((row) => (
                <tr key={`${row.kind} ${row.version}`} className="border-t border-border">
                  <td className={CELL}>{t(`console.reference.document.${row.kind}`)}</td>
                  <td className={CELL}>{row.version}</td>
                  <td className={CELL}>{row.title}</td>
                  <td className={CELL}>
                    {row.published_at === null ? (
                      t('console.reference.draft')
                    ) : (
                      <DateTime at={row.published_at} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form
        className={`grid gap-3 ${CARD}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) {
            publish.reset();
            setAsking(true);
          }
        }}
      >
        <label className="grid gap-1 text-sm font-medium">
          {t('console.reference.column.text')}
          <select
            className="min-h-12 rounded-md border border-input bg-card px-3"
            value={kind}
            onChange={(event) => setKind(event.target.value as LegalDocumentKind)}
          >
            {LEGAL_DOCUMENT_KINDS.map((option) => (
              <option key={option} value={option}>
                {t(`console.reference.document.${option}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {t('console.reference.column.version')}
          <Input value={text.version} onChange={(event) => set({ version: event.target.value })} />
        </label>
        <p className="text-sm text-muted-foreground">
          {t('console.reference.versionHint', {
            example: `${VERSION_PREFIX[kind]}@v2`,
          })}
        </p>
        <label className="grid gap-1 text-sm font-medium">
          {t('console.reference.column.title')}
          <Input value={text.title} onChange={(event) => set({ title: event.target.value })} />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {t('console.reference.body')}
          <Textarea value={text.body} onChange={(event) => set({ body: event.target.value })} />
        </label>
        {reaccept ? <p className="text-sm">{t('console.reference.warning')}</p> : null}
        {drivers ? <p className="text-sm">{t('console.reference.driversWarning')}</p> : null}
        <div>
          <Button type="submit" disabled={!ready}>
            {t('console.reference.publishOpen')}
          </Button>
        </div>
      </form>
      {publish.isSuccess ? (
        <p ref={takeLostFocus} tabIndex={-1} role="status">
          {t('console.reference.published')}
        </p>
      ) : null}
      {asking ? null : lost}
      <ReasonDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('console.reference.publishTitle')}
        confirmLabel={t('console.reference.publish')}
        {...(reaccept ? { confirmWord: 'PUBLISH' } : {})}
        consequence={
          <div className="grid gap-2">
            <p>
              {t('console.reference.publishing', {
                document: t(`console.reference.document.${kind}`),
                version: text.version.trim(),
                title: text.title.trim(),
              })}
            </p>
            <p>
              {reaccept
                ? t('console.reference.warning')
                : drivers
                  ? t('console.reference.driversWarning')
                  : t('console.reference.final')}
            </p>
            {publish.isError ? <Refusal error={publish.error} inDialog /> : null}
            {lost}
          </div>
        }
        pending={publish.isPending}
        onConfirm={(result) => {
          if (inFlight.current) return;
          inFlight.current = true;
          publish.mutate(result.reason);
        }}
      />
    </div>
  );
}
