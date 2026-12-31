// The member search of the sanctions page (design 06 §9.5 search, §9.3): by name (three characters or more) or by a whole
// e-mail address, through admin_search_users (a moderator or an admin with MFA; rate limited and audited by the server).
// A hit is a name and an account state, never an e-mail or a role. Choosing one hands its id and name to the page.
import { adminSearchMembers } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';
import { accountTone, statusLabel } from './labels';
import { StatusBadge } from '../../components/StatusBadge';
import { HIT_LIST, Initials } from '../hits';
import { CARD, SELECT } from '../look';

type Mode = 'name' | 'email';

export function MemberSearch({
  onChoose,
}: {
  onChoose: (userId: string, displayName: string) => void;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [mode, setMode] = useState<Mode>('name');
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState<{ mode: Mode; query: string } | null>(null);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const found = useQuery({
    queryKey: ['sanction', 'search', submitted],
    enabled: submitted !== null,
    // One search per submit: the server rate limits it, so it is never repeated by a refocus.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    queryFn: async ({ signal }) =>
      unwrap(await adminSearchMembers(client, submitted as NonNullable<typeof submitted>, signal)),
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (text === '') return;
    // The same search again after a failure is the same query key, which alone would send nothing.
    if (found.isError && submitted?.mode === mode && submitted.query === text) void found.refetch();
    else setSubmitted({ mode, query: text });
  };

  return (
    <section aria-label={t('console.sanctions.search.title')} className="grid gap-4">
      <form className={`flex flex-wrap items-end gap-3 ${CARD}`} onSubmit={submit}>
        <label className="grid gap-1 text-sm font-medium">
          {t('console.sanctions.search.mode')}
          <select
            className={SELECT}
            value={mode}
            onChange={(event) => setMode(event.target.value === 'email' ? 'email' : 'name')}
          >
            <option value="name">{t('console.sanctions.search.name')}</option>
            <option value="email">{t('console.sanctions.search.email')}</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          {t('console.sanctions.search.query')}
          <Input
            value={query}
            maxLength={254}
            autoComplete="off"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <Button type="submit">{t('console.sanctions.search.submit')}</Button>
      </form>
      {/* Always mounted, so a screen reader hears it (06 §13.2). */}
      <p aria-live="polite">{found.isFetching ? t('console.sanctions.search.searching') : ''}</p>
      {found.isError ? (
        <ErrorMessage
          code={found.error instanceof ReadFailure ? found.error.code : 'unknown'}
          reference={reference}
        />
      ) : null}
      {/* Always mounted, so a screen reader hears the outcome of each search (06 §8.3). */}
      <p aria-live="polite" className={found.data?.rows.length === 0 ? undefined : 'sr-only'}>
        {found.data === undefined
          ? ''
          : found.data.rows.length === 0
            ? t('console.sanctions.search.none')
            : t('console.users.search.count', { found: found.data.rows.length })}
      </p>
      {found.data === undefined || found.data.rows.length === 0 ? null : (
        <>
          <ul aria-label={t('console.sanctions.search.results')} className={HIT_LIST}>
            {found.data.rows.map((hit) => (
              <li key={hit.user_id} className="flex flex-wrap items-center gap-3 px-4 py-2">
                <Initials name={hit.display_name} />
                <Button
                  variant="outline"
                  onClick={() => onChoose(hit.user_id, hit.display_name)}
                  aria-label={t('console.sanctions.search.choose', { name: hit.display_name })}
                >
                  {hit.display_name}
                </Button>
                <StatusBadge
                  tone={accountTone(hit.account_status)}
                  label={statusLabel(t, hit.account_status)}
                />
              </li>
            ))}
          </ul>
          {found.data.more_results ? <p>{t('console.sanctions.search.more')}</p> : null}
        </>
      )}
    </section>
  );
}
