// Members who search unusually often (08 V-10): the day's search counts above limits.search_flag_per_day, for a
// moderator to look at. Counts only: nothing about what was searched exists. The server audits every read, so the
// page does not read again on focus or reconnect.
import { adminListSearchFlags } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import { ReadFailure, unwrap } from '../../api/read-failure';
import { ErrorMessage } from '../../components/ErrorMessage';
import { UserChip } from '../../components/UserChip';
import { formatDay } from '../users/dates';
import { CELL, HEAD_ROW, SELECT, TABLE_CARD } from '../look';

const DAYS = [
  tk('console.searchFlags.today'),
  tk('console.searchFlags.yesterday'),
  tk('console.searchFlags.twoDaysAgo'),
];

/** The Beirut date `back` days before now; en-CA writes a date as yyyy-mm-dd. */
function beirutDay(back: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Beirut' }).format(new Date());
  return new Date(Date.parse(today) - back * 86_400_000).toISOString().slice(0, 10);
}

export function SearchFlagsPage() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const [back, setBack] = useState(0);
  const [reference] = useState(() => crypto.randomUUID().slice(0, 8));
  const day = back === 0 ? null : beirutDay(back);
  const query = useQuery({
    queryKey: ['search-flags', day],
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async ({ signal }) => unwrap(await adminListSearchFlags(client, day, signal)),
  });
  const data = query.data;

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">{t('console.searchFlags.title')}</h1>
      <label className="grid justify-self-start gap-1 text-sm font-medium">
        {t('console.searchFlags.day')}
        <select
          className={SELECT}
          value={back}
          onChange={(event) => setBack(Number(event.target.value))}
        >
          {DAYS.map((label, index) => (
            <option key={label} value={index}>
              {t(label)}
            </option>
          ))}
        </select>
      </label>
      {query.isError ? (
        <ErrorMessage
          code={query.error instanceof ReadFailure ? query.error.code : 'unknown'}
          reference={reference}
        />
      ) : null}
      {query.isPending ? <p role="status">{t('console.searchFlags.loading')}</p> : null}
      {data === undefined ? null : (
        <>
          <p>
            {t('console.searchFlags.intro', {
              threshold: data.threshold,
              day: formatDay(data.day),
            })}
          </p>
          {data.rows.length === 0 ? (
            <p>{t('console.searchFlags.none', { threshold: data.threshold })}</p>
          ) : (
            <div className={TABLE_CARD}>
              <table className="w-full border-collapse text-start text-sm">
                <caption className="sr-only">{t('console.searchFlags.caption')}</caption>
                <thead>
                  <tr className={HEAD_ROW}>
                    <th scope="col" className={`${CELL} text-start`}>
                      {t('console.searchFlags.col.member')}
                    </th>
                    <th scope="col" className={`${CELL} text-end`}>
                      {t('console.searchFlags.col.searches')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.user_id} className="border-b border-border">
                      <th scope="row" className={`${CELL} text-start font-medium`}>
                        <UserChip
                          member={
                            row.display_name === null
                              ? null
                              : { id: row.user_id, displayName: row.display_name }
                          }
                          canOpen
                        />
                      </th>
                      <td className={`${CELL} text-end`}>{row.searches}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data.total > data.rows.length ? (
            <p>{t('console.searchFlags.first', { shown: data.rows.length, total: data.total })}</p>
          ) : null}
        </>
      )}
    </div>
  );
}
