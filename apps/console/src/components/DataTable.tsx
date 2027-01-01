// DataTable (design 06 §8.2): one server page at a time, by keyset (the server's `next_cursor`, `limit` 25 or
// 50). The rows are shown in the server's order: no client-side sort (a page is not the whole list). Loading
// shows a busy skeleton, an empty page the caller's sentence, a failure a generic sentence with Retry (the
// server's detail is never shown). The pages already seen keep their cursors, so Previous goes back without
// asking for the list again; a new list (another queryKey: a filter changed) or another page size starts again
// from the first page, so no cursor is sent for a list it did not come from (review round 1). The table
// scrolls inside its own box under 768 px (06 §8.1).
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { isRefusal } from '../api/read-failure';
import { Button } from './ui/Button';

export const PAGE_SIZES = [25, 50] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

export interface PageRequest {
  cursor: string | null;
  limit: PageSize;
  signal: AbortSignal;
}

export interface DataTablePage<Row> {
  rows: Row[];
  nextCursor: string | null;
}

export interface DataTableColumn<Row> {
  id: string;
  header: string;
  /** A column of numbers sits to the right, header and cells. */
  align?: 'end';
  cell: (row: Row) => ReactNode;
}

export interface DataTableProps<Row> {
  caption: string;
  /** The list's key; the page size and the cursor are added to it. */
  queryKey: QueryKey;
  columns: readonly DataTableColumn<Row>[];
  rowKey: (row: Row) => string;
  fetchPage: (request: PageRequest) => Promise<DataTablePage<Row>>;
  emptyText: string;
  /** False for a list whose every read is audited: no focus, reconnect, retry or page revisit reads again. */
  autoRefetch?: boolean;
  /** A queue reads itself again this often while the tab is visible (06 §8.4). Never for an audited list. */
  refetchInterval?: number;
}

const SKELETON_ROWS = 5;

export function DataTable<Row>({
  caption,
  queryKey,
  columns,
  rowKey,
  fetchPage,
  emptyText,
  autoRefetch = true,
  refetchInterval,
}: DataTableProps<Row>) {
  const { t } = useTranslation();
  const sizeId = useId();
  const [limit, setLimit] = useState<PageSize>(25);
  // cursors[i] is the cursor of page i; page 0 has none. They belong to one list: `list` names it.
  const list = JSON.stringify(queryKey);
  const [paging, setPaging] = useState({ list, cursors: [null] as (string | null)[], page: 0 });
  if (paging.list !== list) setPaging({ list, cursors: [null], page: 0 });
  const { cursors, page } = paging.list === list ? paging : { cursors: [null], page: 0 };
  const cursor = cursors[page] ?? null;
  const query = useQuery({
    queryKey: [...queryKey, limit, cursor],
    queryFn: ({ signal }) => fetchPage({ cursor, limit, signal }),
    // A refused queue is not asked again by itself.
    ...(refetchInterval === undefined
      ? {}
      : {
          refetchInterval: ({ state }: { state: { error: Error | null } }) =>
            isRefusal(state.error) ? false : refetchInterval,
        }),
    // A page already read is never stale then, so Previous draws it from the cache; a new mount reads it anew.
    ...(autoRefetch
      ? {}
      : {
          staleTime: Infinity,
          refetchOnMount: 'always' as const,
          refetchOnWindowFocus: false,
          refetchOnReconnect: false,
          retry: false,
        }),
  });
  const nextCursor = query.data?.nextCursor ?? null;

  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto rounded-lg bg-card shadow-card">
        <table aria-busy={query.isPending} className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-border bg-page text-xs text-muted-foreground">
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={`px-3 py-2 font-semibold ${column.align === 'end' ? 'text-end' : 'text-start'}`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {query.isPending
              ? Array.from({ length: SKELETON_ROWS }, (_, index) => (
                  <tr key={index} aria-hidden="true" className="border-b border-border">
                    {columns.map((column) => (
                      <td key={column.id} className="px-3 py-2">
                        <span className="block h-4 animate-pulse rounded bg-muted" />
                      </td>
                    ))}
                  </tr>
                ))
              : null}
            {query.data?.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-6 text-center text-muted-foreground"
                >
                  {emptyText}
                </td>
              </tr>
            ) : null}
            {/* Rows already read stay under the error of a failed re-read (07 §5.11); a refusal drops them. */}
            {query.data !== undefined
              ? query.data.rows.map((row) => (
                  <tr key={rowKey(row)} className="border-b border-border">
                    {columns.map((column) => (
                      <td
                        key={column.id}
                        className={column.align === 'end' ? 'px-3 py-2 text-end' : 'px-3 py-2'}
                      >
                        {column.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))
              : null}
          </tbody>
        </table>
      </div>
      {/* Always mounted, so a screen reader hears the change of text (review round 1). */}
      <p role="status" className="sr-only">
        {query.isPending
          ? t('console.table.loading')
          : query.data?.rows.length === 0
            ? t('console.table.empty')
            : ''}
      </p>
      {query.isError ? (
        <div role="alert" className="flex items-center gap-3 text-destructive">
          <span>{t('console.table.error')}</span>
          <Button
            variant="outline"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            {t('console.table.retry')}
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <label htmlFor={sizeId} className="text-sm">
          {t('console.table.pageSize')}
        </label>
        <select
          id={sizeId}
          className="min-h-12 rounded-md border border-input bg-card px-3 text-foreground focus-visible:outline-2 focus-visible:outline-ring"
          value={limit}
          onChange={(event) => {
            setLimit(Number(event.target.value) === 50 ? 50 : 25);
            setPaging({ list, cursors: [null], page: 0 });
          }}
        >
          {PAGE_SIZES.map((size) => (
            <option key={size} value={size}>
              {size}
            </option>
          ))}
        </select>
        <Button
          variant="outline"
          disabled={page === 0}
          onClick={() => {
            setPaging((current) => ({ ...current, page: Math.max(0, current.page - 1) }));
          }}
        >
          {t('console.table.previous')}
        </Button>
        <Button
          variant="outline"
          disabled={nextCursor === null}
          onClick={() => {
            setPaging((current) => ({
              ...current,
              cursors: [...current.cursors.slice(0, current.page + 1), nextCursor],
              page: current.page + 1,
            }));
          }}
        >
          {t('console.table.next')}
        </Button>
      </div>
    </div>
  );
}
