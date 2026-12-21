// C06 Staff and roles, read side (design 06 §9.6): every member who holds a staff role, one row each: name, account
// state, roles with who granted them and when, last console sign-in, and whether MFA is enrolled (admin_list_staff;
// a read, not audited). Granting and revoking a role are the next part's. The page has no guard of its own yet
// (B19's AuthProvider is a separate pull request); the server's `require_staff` decides who may read (admin only),
// and a refusal shows the console's sentence and no table. No e-mail, member role or id is read or shown.
import { adminListStaff, type StaffMember } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { unwrap } from '../../api/read-failure';
import { DateTime } from '../../components/DateTime';
import { ErrorMessage } from '../../components/ErrorMessage';
import { statusLabel } from '../sanctions/labels';
import { roleLabel } from './labels';

export function StaffPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const query = useQuery({
    queryKey: ['staff'],
    queryFn: async ({ signal }) => unwrap(await adminListStaff(client, signal)),
  });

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
    body = <StaffTable staff={query.data} />;
  }
  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">{t('console.staff.title')}</h1>
      {body}
    </div>
  );
}

function StaffTable({ staff }: { staff: StaffMember[] }) {
  const { t } = useTranslation();
  return (
    <table className="w-full max-w-5xl border-collapse text-start">
      <caption className="sr-only">{t('console.staff.caption')}</caption>
      <thead>
        <tr className="border-b border-border">
          {(['name', 'account', 'roles', 'signIn', 'mfa'] as const).map((column) => (
            <th key={column} scope="col" className="p-2 text-start">
              {t(`console.staff.col.${column}`)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {staff.map((member) => (
          <tr key={member.user_id} className="border-b border-border align-top">
            <th scope="row" className="p-2 text-start font-medium">
              {member.display_name}
            </th>
            <td className="p-2">{statusLabel(t, member.account_status)}</td>
            <td className="p-2">
              <ul className="grid gap-2">
                {member.roles.map((role) => (
                  <li key={role.role} className="grid">
                    <span className="font-medium">{roleLabel(t, role.role)}</span>
                    <span className="text-muted-foreground">
                      {role.granted_by === null
                        ? t('console.staff.grantedByNone')
                        : t('console.staff.grantedBy', { name: role.granted_by.display_name })}
                    </span>
                    <span className="text-muted-foreground">
                      <DateTime at={role.granted_at} />
                    </span>
                  </li>
                ))}
              </ul>
            </td>
            <td className="p-2">
              {member.last_sign_in_at === null ? (
                t('console.staff.neverSignedIn')
              ) : (
                <DateTime at={member.last_sign_in_at} />
              )}
            </td>
            <td className="p-2">
              {member.mfa_enrolled ? t('console.staff.mfa.yes') : t('console.staff.mfa.no')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
