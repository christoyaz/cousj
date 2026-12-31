// C06 Staff and roles, read side (design 06 §9.6): every member who holds a staff role, one row each: name, account
// state, roles with who granted them and when, last console sign-in, and whether MFA is enrolled (admin_list_staff;
// a read, not audited), and the two writes: grant a role (admin_grant_role, after the §9.5 member search) and revoke
// one (admin_revoke_role). Both go through the console's ReasonDialog (a grant also asks for the typed word GRANT), and
// a refused call keeps the dialog and its text. The page has no guard of its own yet (B19's AuthProvider is a separate
// pull request); the server's `require_staff` decides who may read or write (admin only, with a recent SSO sign-in)
// and checks every rule again (self, last admin, active target, role already held). No e-mail or member role is read
// or shown; a member's id is sent with a change and never shown.
import {
  adminGrantRole,
  adminListStaff,
  adminRevokeRole,
  type StaffMember,
} from '@cousj/api-client';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DateTime } from '../../components/DateTime';
import { DialogRefusal } from '../../components/DialogRefusal';
import { ErrorMessage } from '../../components/ErrorMessage';
import { ReasonDialog, type ReasonResult } from '../../components/ReasonDialog';
import { Button } from '../../components/ui/Button';
import { statusLabel } from '../sanctions/labels';
import { GrantRole } from './GrantRole';
import { roleLabel } from './labels';
import { isStaffRole, type RoleChange } from './roleChange';
import { Check } from 'lucide-react';
import { CARD, CELL, HEAD_ROW, TABLE_CARD } from '../look';

// Long enough for a slow link, short enough that a stuck call frees the dialog.
const CALL_LIMIT_MS = 20_000;
// The word typed before a grant (06 §9.6); the same in every language, as the design writes it.
const GRANT_WORD = 'GRANT';

class CallFailed extends Error {}

export function StaffPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const queryClient = useQueryClient();
  const [reference, setReference] = useState(() => crypto.randomUUID().slice(0, 8));
  const [change, setChange] = useState<RoleChange | null>(null);
  const [done, setDone] = useState<string | null>(null);
  // A new key after each grant starts the member search again, empty.
  const [grants, setGrants] = useState(0);
  // True from the click to the answer: the mutation's own pending flag reaches the screen a tick later.
  const inFlight = useRef(false);
  // The button that opened the dialog may go with the change (a revoked role): focus what was done instead.
  const doneLine = useRef<HTMLParagraphElement>(null);
  const query = useQuery({
    queryKey: ['staff'],
    queryFn: async ({ signal }) => unwrap(await adminListStaff(client, signal)),
  });

  // Released as soon as the write is answered, by the mutation itself and not by mutate(): opening the next dialog
  // resets the mutation (dropping mutate()'s callbacks) while this one still reads the list again, and Confirm
  // would then send nothing.
  const release = () => {
    inFlight.current = false;
  };
  const save = useMutation({
    onMutate: ({ result }: { change: RoleChange; result: ReasonResult }) =>
      setReference(result.clientRequestId.slice(0, 8)),
    mutationFn: async ({
      change: target,
      result,
    }: {
      change: RoleChange;
      result: ReasonResult;
    }) => {
      const call = target.kind === 'grant' ? adminGrantRole : adminRevokeRole;
      const answer = await call(
        client,
        { userId: target.userId, role: target.role, reason: result.reason },
        AbortSignal.timeout(CALL_LIMIT_MS),
      );
      if (answer.error !== null) throw new CallFailed(answer.error.code);
      return target;
    },
    onSuccess: async (target) => {
      release();
      setDone(
        target.kind === 'grant'
          ? t('console.staff.grant.done', values(target))
          : t('console.staff.revoke.done', values(target)),
      );
      setChange(null);
      if (target.kind === 'grant') setGrants((count) => count + 1);
      // The member's page and search hits show the roles too: neither may keep the old ones. The searches are
      // not sent again (the server counts and audits each one): their hits are dropped or left as they are.
      queryClient.removeQueries({ queryKey: ['user', 'search'] });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['staff'] }),
        queryClient.invalidateQueries({ queryKey: ['user', 'detail'] }),
        queryClient.invalidateQueries({ queryKey: ['sanction', 'member'] }),
      ]);
    },
    // The roles changed under this admin (another admin acted first): read the list again so the table is true.
    onError: async (error) => {
      release();
      if (
        error instanceof CallFailed &&
        (error.message === 'invalid_state' || error.message === 'already_has_role')
      ) {
        await queryClient.invalidateQueries({ queryKey: ['staff'] });
      }
    },
  });
  // The words the dialogs and the status line put in their sentences.
  const values = (target: RoleChange) => ({ name: target.name, role: roleLabel(t, target.role) });
  const open = (next: RoleChange) => {
    save.reset();
    setDone(null);
    setChange(next);
  };
  const confirm = (result: ReasonResult) => {
    if (inFlight.current || change === null) return;
    inFlight.current = true;
    save.mutate({ change, result });
  };
  const failure = save.error instanceof CallFailed ? save.error.message : 'unknown';
  const refusal =
    save.error === null ? null : <DialogRefusal code={failure} reference={reference} />;

  useEffect(() => {
    if (done === null) return;
    // After the dialog has let go of the focus.
    const timer = setTimeout(() => doneLine.current?.focus(), 0);
    return () => clearTimeout(timer);
  }, [done]);

  let body;
  if (query.data === undefined && query.isError) {
    const code =
      'code' in query.error && typeof query.error.code === 'string' ? query.error.code : 'unknown';
    body = <ErrorMessage code={code} reference={reference} />;
  } else if (query.data === undefined) {
    body = <p role="status">{t('console.staff.loading')}</p>;
  } else if (query.data.length === 0) {
    body = <p>{t('console.staff.empty')}</p>;
  } else {
    body = <StaffTable staff={query.data} onRevoke={open} />;
  }
  // The list read before stays, but the page says it could not be read again: it may show a revoked role.
  const stale =
    query.data !== undefined && query.isError ? (
      <ErrorMessage
        code={
          'code' in query.error && typeof query.error.code === 'string'
            ? query.error.code
            : 'unknown'
        }
        reference={reference}
      />
    ) : null;
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">{t('console.staff.title')}</h1>
      {done === null ? null : (
        <p ref={doneLine} tabIndex={-1} role="status" className={CARD}>
          {done}
        </p>
      )}
      {stale}
      {body}
      <GrantRole key={grants} onGrant={open} />
      <ReasonDialog
        open={change !== null}
        onOpenChange={(next) => {
          if (!next) setChange(null);
        }}
        title={
          change === null
            ? ''
            : change.kind === 'grant'
              ? t('console.staff.grant.dialogTitle', values(change))
              : t('console.staff.revoke.title', values(change))
        }
        confirmLabel={
          change?.kind === 'grant'
            ? t('console.staff.grant.confirm')
            : t('console.staff.revoke.confirm')
        }
        confirmWord={change?.kind === 'grant' ? GRANT_WORD : undefined}
        pending={save.isPending}
        consequence={
          <div className="grid gap-1">
            {change === null ? null : change.kind === 'grant' ? (
              <>
                <p>{t('console.staff.grant.confidentiality')}</p>
                <p>{t('console.staff.grant.mfa')}</p>
              </>
            ) : (
              <p>{t('console.staff.revoke.summary', values(change))}</p>
            )}
            {refusal}
          </div>
        }
        onConfirm={confirm}
      />
    </div>
  );
}

function StaffTable({
  staff,
  onRevoke,
}: {
  staff: StaffMember[];
  onRevoke: (change: RoleChange) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className={TABLE_CARD}>
      <table className="w-full border-collapse text-start text-sm">
        <caption className="sr-only">{t('console.staff.caption')}</caption>
        <thead>
          <tr className={HEAD_ROW}>
            {(['name', 'account', 'roles', 'signIn', 'mfa'] as const).map((column) => (
              <th key={column} scope="col" className={`${CELL} text-start`}>
                {t(`console.staff.col.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {staff.map((member) => (
            <tr key={member.user_id} className="border-b border-border">
              <th scope="row" className={`${CELL} text-start font-medium`}>
                {member.display_name}
              </th>
              <td className={CELL}>{statusLabel(t, member.account_status)}</td>
              <td className={CELL}>
                <ul className="grid gap-2">
                  {member.roles.map((role) => (
                    <li key={role.role} className="flex flex-wrap items-center gap-x-3">
                      <span className="font-medium">{roleLabel(t, role.role)}</span>
                      {isStaffRole(role.role) ? (
                        <RevokeButton member={member} role={role.role} onRevoke={onRevoke} />
                      ) : null}
                      <span className="inline-flex flex-col text-xs text-muted-foreground">
                        <span>
                          {role.granted_by === null
                            ? t('console.staff.grantedByNone')
                            : t('console.staff.grantedBy', { name: role.granted_by.display_name })}
                        </span>
                        <span>
                          <DateTime at={role.granted_at} />
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              </td>
              <td className={CELL}>
                {member.last_sign_in_at === null ? (
                  t('console.staff.neverSignedIn')
                ) : (
                  <DateTime at={member.last_sign_in_at} />
                )}
              </td>
              <td className={CELL}>
                {member.mfa_enrolled ? (
                  <span className="inline-flex items-center gap-1">
                    <Check aria-hidden="true" className="size-4 text-success" />
                    {t('console.staff.mfa.yes')}
                  </span>
                ) : (
                  <span>{t('console.staff.mfa.no')}</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RevokeButton({
  member,
  role,
  onRevoke,
}: {
  member: StaffMember;
  role: 'moderator' | 'admin';
  onRevoke: (change: RoleChange) => void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      variant="outline"
      aria-label={t('console.staff.revoke.title', {
        role: roleLabel(t, role),
        name: member.display_name,
      })}
      onClick={() =>
        onRevoke({ kind: 'revoke', userId: member.user_id, name: member.display_name, role })
      }
    >
      {t('console.staff.revoke.button')}
    </Button>
  );
}
