// C05 Users, search (design 06 §9.5, AC-16): find a member by name (three characters or more, refused here before any
// call) or by a whole e-mail address through admin_search_users (a moderator or an admin with MFA; the server rate
// limits it and audits it as user.search). A hit is a UserChip linking to the member's page with the account state, the staff
// roles and the month the member joined: never an e-mail, a member role or a place. No empty listing, no wildcard, no
// export, and the query stays in this page's state, never in the address (R-5). One search per submit: it is not
// repeated by a refocus, since the server counts every call.
import { adminSearchUsers } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { ErrorMessage } from '../../components/ErrorMessage';
import { UserChip } from '../../components/UserChip';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { accountTone, statusLabel } from '../sanctions/labels';
import { StatusBadge } from '../../components/StatusBadge';
import { HIT_LIST, HIT_ROW, Initials } from '../hits';
import { SELECT } from '../look';
import { roleLabel } from '../staff/labels';
import { formatMonth } from './dates';

type Mode = 'name' | 'email';
const MIN_NAME = 3;

export function UsersPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [mode, setMode] = useState<Mode>('name');
  const [text, setText] = useState('');
  const [tooShort, setTooShort] = useState(false);
  const [submitted, setSubmitted] = useState<{ mode: Mode; query: string } | null>(null);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const found = useQuery({
    queryKey: ['user', 'search', submitted],
    enabled: submitted !== null,
    staleTime: Infinity,
    retry: false,
    // An errored search has no data, so it counts as stale: without these two it would be sent again on every
    // refocus or reconnect, and the server counts and audits each call.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) =>
      unwrap(await adminSearchUsers(client, submitted as NonNullable<typeof submitted>, signal)),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const query = text.trim();
    if (query === '') return;
    const refused = mode === 'name' && query.length < MIN_NAME;
    setTooShort(refused);
    // A refused query drops the earlier answer from view, so the alert is not read beside stale hits.
    if (refused) setSubmitted(null);
    // The same search again after a failure is the same query key, which alone would send nothing.
    else if (found.isError && submitted?.mode === mode && submitted.query === query)
      void found.refetch();
    else setSubmitted({ mode, query });
  };

  return (
    <div className="grid gap-6">
      <h1 className="text-2xl font-semibold">{t('console.users.title')}</h1>
      <form
        aria-label={t('console.users.search.title')}
        className="flex flex-wrap items-end gap-3"
        onSubmit={submit}
      >
        <label className="grid gap-1 text-sm font-medium">
          {t('console.users.search.mode')}
          <select
            className={SELECT}
            value={mode}
            onChange={(event) => setMode(event.target.value === 'email' ? 'email' : 'name')}
          >
            <option value="name">{t('console.users.search.name')}</option>
            <option value="email">{t('console.users.search.email')}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {t('console.users.search.query')}
          <Input
            value={text}
            maxLength={254}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <Button type="submit">{t('console.users.search.submit')}</Button>
      </form>
      {tooShort ? <p role="alert">{t('console.users.search.tooShort')}</p> : null}
      {found.isError ? (
        <ErrorMessage
          code={found.error instanceof ReadFailure ? found.error.code : 'unknown'}
          reference={reference}
        />
      ) : null}
      {/* Always mounted, so a screen reader hears the outcome of each search (06 §8.3). */}
      <p
        aria-live="polite"
        className={found.isFetching || found.data?.rows.length === 0 ? undefined : 'sr-only'}
      >
        {found.isFetching
          ? t('console.users.search.searching')
          : found.data === undefined
            ? ''
            : found.data.rows.length === 0
              ? t('console.users.search.none')
              : t('console.users.search.count', { found: found.data.rows.length })}
      </p>
      {found.data === undefined || found.data.rows.length === 0 ? null : (
        <>
          <div className="@container">
            <ul aria-label={t('console.users.search.results')} className={HIT_LIST}>
              {found.data.rows.map((hit) => (
                <li key={hit.user_id} className={HIT_ROW}>
                  <Initials name={hit.display_name} />
                  <span className="min-w-0">
                    <UserChip member={{ id: hit.user_id, displayName: hit.display_name }} canOpen />
                  </span>
                  <span>
                    <StatusBadge
                      tone={accountTone(hit.account_status)}
                      label={statusLabel(t, hit.account_status)}
                    />
                  </span>
                  <span className="text-muted-foreground">
                    {hit.staff_roles.map((role) => roleLabel(t, role)).join(', ')}
                  </span>
                  <span className="text-muted-foreground">
                    {t('console.users.hit.since', { month: formatMonth(hit.member_since) })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
          {found.data.more_results ? <p>{t('console.users.search.more')}</p> : null}
        </>
      )}
    </div>
  );
}
