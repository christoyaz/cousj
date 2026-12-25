// The Consents page's calls (05 §2: screens call hooks from here, never Supabase), through @cousj/api-client and
// parsed by @cousj/schemas, each under the 10 s limit of 05 §4.4. M59 reads list_my_consents and withdraws with
// record_consent (the client's withdrawConsent), at the version the grant named. M60 reads get_data_export,
// asks the export-my-data function for the file (it waits for the build, so its limit is longer), and downloads it
// from a fresh signed link, once that link is on this build's own API origin, for the share sheet.
import {
  getDataExport,
  getDeletionBlockers,
  getPrivacySummary,
  listMyConsents,
  requestDataExport,
  signDataExport,
  withdrawConsent,
  type Consent,
  type ConsentPurpose,
  type ConsentRecord,
  type DeletionBlocker,
  type DataExportRead,
  type ExportFile,
  type PrivacySummary,
  type ReadError,
  type RpcResult,
} from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getApiUrl, getSupabase } from '../../lib/supabase';
import { EXPORT_POLL_MS, EXPORT_REQUEST_TIMEOUT_MS } from './export-timing';
import { shareExportFile } from '../../lib/export-file';
import { isOwnApiLink } from './export-link';

export const PRIVACY_TIMEOUT_MS = 10_000;

export type ConsentsQuery =
  | { status: 'loading' }
  | { status: 'error'; error: ReadError }
  | { status: 'ready'; consents: Consent[] };

const UNKNOWN: ReadError = { code: 'unknown', params: {}, hint: null };

/** The caller's consents (M59), and a way to read them again. */
export function useMyConsents(): {
  query: ConsentsQuery;
  /** True when the latest read failed: a list on screen is the one read before (05 §4.1 S-ERR). */
  stale: boolean;
  /** True while a read asked for by `reload` is running. */
  retrying: boolean;
  reload: (keep?: boolean) => void;
  /** A withdrawal the server answered: the row says so even when the next read fails. */
  markWithdrawn: (purpose: ConsentPurpose) => void;
} {
  const [attempt, setAttempt] = useState(0);
  // A reload after an action: if it fails, the list already on screen stays.
  const keepHeld = useRef(false);
  const [query, setQuery] = useState<ConsentsQuery>({ status: 'loading' });
  const [stale, setStale] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PRIVACY_TIMEOUT_MS);
    listMyConsents(getSupabase(), controller.signal)
      .then((result) => {
        if (!live) return;
        setStale(result.error !== null);
        setQuery((held) =>
          result.error === null
            ? { status: 'ready', consents: result.data }
            : keepHeld.current && held.status === 'ready'
              ? held
              : { status: 'error', error: result.error },
        );
      })
      .catch(() => {
        if (!live) return;
        setStale(true);
        setQuery((held) =>
          keepHeld.current && held.status === 'ready' ? held : { status: 'error', error: UNKNOWN },
        );
      })
      .finally(() => {
        clearTimeout(timer);
        if (live) setRetrying(false);
      });
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  // A reload keeps the list on screen until the new answer replaces it (a withdrawal's refresh).
  const reload = useCallback((keep?: boolean) => {
    keepHeld.current = keep === true;
    setRetrying(true);
    setAttempt((count) => count + 1);
  }, []);
  const markWithdrawn = useCallback((purpose: ConsentPurpose) => {
    const at = new Date().toISOString();
    setQuery((held) =>
      held.status === 'ready'
        ? {
            status: 'ready',
            consents: held.consents.map((c) =>
              c.purpose === purpose ? { ...c, state: 'withdrawn', at, upToDate: false } : c,
            ),
          }
        : held,
    );
  }, []);
  return { query, stale, retrying, reload, markWithdrawn };
}

/** Withdraws one optional consent at the version its grant named; never rejects. */
export async function withdraw(
  purpose: ConsentPurpose,
  version: string,
): Promise<RpcResult<ConsentRecord>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PRIVACY_TIMEOUT_MS);
  try {
    return await withdrawConsent(getSupabase(), purpose, version, controller.signal);
  } catch {
    return { data: null, error: UNKNOWN };
  } finally {
    clearTimeout(timer);
  }
}

export type DataExportQuery =
  | { status: 'loading' }
  | { status: 'error'; error: ReadError }
  | { status: 'ready'; read: DataExportRead };

/**
 * The caller's export and when the next may be asked (M60), read again every few seconds while it prepares. A read
 * that fails keeps the answer already held (the page stays as it was and keeps reading); only a page that has
 * nothing yet shows the error. `reload` answers with the read it started, or null when that read failed or was
 * cut short, so a caller can wait for it.
 */
export function useDataExport(): {
  query: DataExportQuery;
  reload: () => Promise<DataExportRead | null>;
} {
  const [attempt, setAttempt] = useState(0);
  // Counts the reads that have answered, so the next poll is timed from the last answer, not from a read's start.
  const [answered, setAnswered] = useState(0);
  const [query, setQuery] = useState<DataExportQuery>({ status: 'loading' });
  const waiting = useRef<((read: DataExportRead | null) => void)[]>([]);

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PRIVACY_TIMEOUT_MS);
    const answer = (read: DataExportRead | null) => {
      const callers = waiting.current;
      waiting.current = [];
      for (const resolve of callers) resolve(read);
    };
    getDataExport(getSupabase(), controller.signal)
      .then((result) => {
        if (!live) return;
        setQuery((held) =>
          result.error === null
            ? { status: 'ready', read: result.data }
            : held.status === 'ready'
              ? held
              : { status: 'error', error: result.error },
        );
        setAnswered((count) => count + 1);
        answer(result.error === null ? result.data : null);
      })
      .catch(() => {
        if (!live) return;
        setQuery((held) => (held.status === 'ready' ? held : { status: 'error', error: UNKNOWN }));
        setAnswered((count) => count + 1);
        answer(null);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  // Leaving the page ends every wait; a read cut short by a newer one leaves its waiters for that read.
  useEffect(
    () => () => {
      const callers = waiting.current;
      waiting.current = [];
      for (const resolve of callers) resolve(null);
    },
    [],
  );

  const reload = useCallback(
    () =>
      new Promise<DataExportRead | null>((resolve) => {
        waiting.current.push(resolve);
        setAttempt((count) => count + 1);
      }),
    [],
  );

  // A preparing export is read again until it is ready or has failed, whether or not the last read answered, and timed from the last answer so a slow read is not cut short.
  useEffect(() => {
    if (query.status !== 'ready' || query.read.export?.status !== 'preparing') return undefined;
    const timer = setTimeout(() => void reload(), EXPORT_POLL_MS);
    return () => clearTimeout(timer);
  }, [query, answered, reload]);

  return { query, reload };
}

/** Asks for the member's export and waits for the file; never rejects. A lost answer is a read's to settle. */
export async function requestExport(): Promise<RpcResult<ExportFile>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXPORT_REQUEST_TIMEOUT_MS);
  try {
    return await requestDataExport(getSupabase(), controller.signal);
  } catch {
    return { data: null, error: UNKNOWN };
  } finally {
    clearTimeout(timer);
  }
}

/** What saving the file came to: the share sheet closed, the link was refused (not on our API), the download or
 * the sheet failed, or the server said no. */
export type SaveResult =
  | { kind: 'opened' }
  | { kind: 'refused' }
  | { kind: 'failed' }
  | { kind: 'cancelled' }
  | { kind: 'error'; error: ReadError };

/**
 * Signs a fresh link for the ready export, downloads it and hands the file to the share sheet (export-file.ts).
 * The link is used only on this build's own API origin, never after the caller's signal was aborted (the member
 * left the page), and is never stored or logged.
 */
export async function saveExport(exportId: string, signal: AbortSignal): Promise<SaveResult> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop);
  const timer = setTimeout(stop, PRIVACY_TIMEOUT_MS);
  let signed: RpcResult<ExportFile>;
  try {
    signed = await signDataExport(getSupabase(), exportId, controller.signal);
  } catch {
    return signal.aborted ? { kind: 'cancelled' } : { kind: 'error', error: UNKNOWN };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
  if (signal.aborted) return { kind: 'cancelled' };
  if (signed.error !== null) return { kind: 'error', error: signed.error };
  if (signed.data.status !== 'ready') return { kind: 'error', error: UNKNOWN };
  if (!isOwnApiLink(signed.data.url, getApiUrl())) return { kind: 'refused' };
  return { kind: await shareExportFile(signed.data.url, signal) };
}

export type PrivacySummaryQuery =
  | { status: 'loading' }
  | { status: 'error'; error: ReadError }
  | { status: 'ready'; summary: PrivacySummary };

/** The retention times of M58's list, and a way to read them again. */
export function usePrivacySummary(): { query: PrivacySummaryQuery; reload: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState<PrivacySummaryQuery>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PRIVACY_TIMEOUT_MS);
    getPrivacySummary(getSupabase(), controller.signal)
      .then((result) => {
        if (!live) return;
        setQuery(
          result.error === null
            ? { status: 'ready', summary: result.data }
            : { status: 'error', error: result.error },
        );
      })
      .catch(() => {
        if (live) setQuery({ status: 'error', error: UNKNOWN });
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt]);

  const reload = useCallback(() => {
    setQuery({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);
  return { query, reload };
}

export type BlockersQuery =
  | { status: 'loading' }
  | { status: 'error'; error: ReadError }
  | { status: 'ready'; blockers: DeletionBlocker[] };

/**
 * What still runs for the member (M61: a trip in progress, an open dispute), and a way to read it again. With
 * `keepLast`, a list that was read stays on the screen while a later read is out or fails (05 §4.1 S-ERR).
 */
export function useDeletionBlockers(keepLast = false): {
  query: BlockersQuery;
  reload: () => void;
} {
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState<BlockersQuery>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PRIVACY_TIMEOUT_MS);
    getDeletionBlockers(getSupabase(), controller.signal)
      .then((result) => {
        if (!live) return;
        setQuery((last) =>
          result.error === null
            ? { status: 'ready', blockers: result.data }
            : keepLast && last.status === 'ready'
              ? last
              : { status: 'error', error: result.error },
        );
      })
      .catch(() => {
        if (live)
          setQuery((last) =>
            keepLast && last.status === 'ready' ? last : { status: 'error', error: UNKNOWN },
          );
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [attempt, keepLast]);

  const reload = useCallback(() => {
    setQuery((last) => (keepLast && last.status === 'ready' ? last : { status: 'loading' }));
    setAttempt((n) => n + 1);
  }, [keepLast]);
  return { query, reload };
}
