// The body C09 Rules and C10 App settings share (design 06 §9.9, §9.10, §11): the registry read through
// admin_list_settings, narrowed to the page's groups, drawn by VersionedSettingsForm and saved through
// admin_update_settings. The server decides who may read and who may save (a moderator reads the rules groups and a
// save is `forbidden`); useStaff only decides which controls to offer, and only an answer that says admin offers them.
// A save's answer goes into the registry as read, so nothing asks to be saved twice when the read that follows fails.
// After a save, or a `version_conflict` (someone else saved a key first), the registry is read again; the form keeps
// what was typed over keys whose version has not moved, so no value is saved over one nobody has seen.
import { adminListSettings, adminUpdateSettings, type SettingChange } from '@cousj/api-client';
import type { SettingRow } from '@cousj/schemas';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { useStaff } from '../../auth/useStaff';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { takeLostFocus } from '../../components/focus';
import type { ReasonResult } from '../../components/ReasonDialog';
import { VersionedSettingsForm } from '../../components/VersionedSettingsForm';

const CALL_LIMIT_MS = 15_000;

class SaveFailed extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, unknown>,
  ) {
    super(code);
  }
}

const errorCode = (error: unknown): string =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : 'unknown';

export function SettingsView({
  title,
  includes,
  adminOnly = false,
}: {
  title: string;
  /** Whether a registry group belongs to this page. */
  includes: (group: string) => boolean;
  /** The page is for admins only (C10): a moderator is told so and nothing is read. */
  adminOnly?: boolean;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const staff = useStaff();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [saved, setSaved] = useState(false);
  const inFlight = useRef(false);
  const blocked = adminOnly && staff?.admin !== true;

  const query = useQuery({
    queryKey: ['settings'],
    enabled: !blocked,
    queryFn: async ({ signal }) => unwrap(await adminListSettings(client, null, signal)),
  });
  const save = useMutation({
    mutationFn: async (input: { changes: SettingChange[]; result: ReasonResult }) => {
      const answer = await adminUpdateSettings(
        client,
        { changes: input.changes, reason: input.result.reason },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new SaveFailed(answer.error.code, answer.error.params);
      return answer.data;
    },
    onSuccess: async (data) => {
      queryClient.setQueryData<SettingRow[]>(['settings'], (rows) =>
        rows?.map((row) => {
          const next = data.find((item) => item.key === row.key);
          return next === undefined
            ? row
            : { ...row, value: next.value, version: next.version, updated_at: next.updated_at };
        }),
      );
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: async (error) => {
      setSaved(false);
      if (error instanceof SaveFailed && error.code === 'version_conflict') {
        await queryClient.invalidateQueries({ queryKey: ['settings'] });
      }
    },
  });
  const conflict =
    save.error instanceof SaveFailed && save.error.code === 'version_conflict' ? save.error : null;
  const refused = save.isError && conflict === null ? errorCode(save.error) : null;

  let body: ReactNode;
  if (blocked) {
    body =
      staff === undefined ? (
        <p role="status">{t('console.settings.loading')}</p>
      ) : staff === null ? (
        <ErrorMessage code="unknown" reference={reference} />
      ) : (
        <p>{t('console.settings.adminOnly')}</p>
      );
  } else if (query.data === undefined && query.isError) {
    body = <ErrorMessage code={errorCode(query.error)} reference={reference} />;
  } else if (query.data === undefined) {
    body = <p role="status">{t('console.settings.loading')}</p>;
  } else {
    const rows = query.data.filter((row) => includes(row.group));
    body = (
      <>
        {/* The values stay on the page when a later read fails, so it says that they may be old. */}
        {/* Always there, so that a screen reader hears the line arrive; a read paused offline says it too. */}
        <p role="status" className={query.isError || query.isPaused ? undefined : 'sr-only'}>
          {query.isError || query.isPaused ? t('console.settings.stale') : null}
        </p>
        {saved ? (
          <p role="status" tabIndex={-1} ref={takeLostFocus}>
            {t('console.settings.saved')}
          </p>
        ) : null}
        {conflict === null ? null : (
          <p role="alert" tabIndex={-1} ref={takeLostFocus} className="wrap-anywhere">
            {t('console.settings.conflict', {
              key: typeof conflict.params['key'] === 'string' ? conflict.params['key'] : '',
            })}
          </p>
        )}
        <VersionedSettingsForm
          toldKey={typeof conflict?.params['key'] === 'string' ? conflict.params['key'] : undefined}
          rows={rows}
          canEdit={staff?.admin === true}
          pending={save.isPending}
          failure={refused === null ? null : <DialogRefusal code={refused} reference={reference} />}
          onSave={(changes, result) => {
            if (inFlight.current) return;
            inFlight.current = true;
            setSaved(false);
            save.mutate(
              { changes, result },
              {
                onSettled: () => {
                  inFlight.current = false;
                },
              },
            );
          }}
        />
      </>
    );
  }
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {body}
    </div>
  );
}
