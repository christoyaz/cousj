// M69's read and delete (05 M69; B91): list_saved_searches once when the page opens, under 05 §4.4's 10 s; delete
// drops the row once it went through, or when it is already gone (not_found). A refusal or a thrown call keeps the
// row and says `failed`; a second tap on a row being deleted sends nothing. retry() reads again, and a read that
// does not get through then keeps the list already shown. The pins and places
// are personal data: state only, never logged. `refused` says the server turned the
// read down (saved rides off), which trying again cannot change.
import { deleteSavedSearch, listSavedSearches, type SavedSearch } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';

const TIMEOUT_MS = 10_000;
/** A read that did not get through says nothing about the list: the one already shown stays (05 §4.1). */
const NOT_THROUGH: readonly string[] = ['network', 'timeout', 'edge_blocked', 'unknown'];

export type SavedRidesState =
  | { status: 'loading' }
  | { status: 'error'; retrying: boolean }
  | { status: 'ready'; rides: readonly SavedSearch[] };

export function useSavedRides(): {
  state: SavedRidesState;
  deletingIds: readonly string[];
  remove: (id: string) => Promise<'deleted' | 'failed' | null>;
  retry: () => void;
  refused: boolean;
} {
  const [refused, setRefused] = useState(false);
  const [state, setState] = useState<SavedRidesState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [deletingIds, setDeletingIds] = useState<readonly string[]>([]);
  const busy = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const read = new AbortController();
    const timer = setTimeout(() => read.abort(), TIMEOUT_MS);
    let live = true;
    const failed = { next: { status: 'error', retrying: false } as const, keeps: true };
    void listSavedSearches(getSupabase(), read.signal)
      .then((result): { next: SavedRidesState; keeps: boolean } =>
        result.error === null
          ? { next: { status: 'ready', rides: result.data }, keeps: false }
          : { ...failed, keeps: NOT_THROUGH.includes(result.error.code) },
      )
      .catch(() => failed)
      .then(({ next, keeps }) => {
        if (live) setRefused(next.status === 'error' && !keeps);
        if (live) setState((last) => (keeps && last.status === 'ready' ? last : next));
      })
      .finally(() => clearTimeout(timer));
    return () => {
      live = false;
      clearTimeout(timer);
      read.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState((last) => (last.status === 'error' ? { status: 'error', retrying: true } : last));
    setAttempt((count) => count + 1);
  }, []);

  const remove = useCallback(async (id: string) => {
    if (busy.current.has(id)) return null;
    busy.current.add(id);
    setDeletingIds((last) => [...last, id]);
    const call = new AbortController();
    const timer = setTimeout(() => call.abort(), TIMEOUT_MS);
    let gone: boolean;
    try {
      const result = await deleteSavedSearch(getSupabase(), id, call.signal);
      gone = result.error === null || result.error.code === 'not_found';
    } catch {
      gone = false;
    }
    clearTimeout(timer);
    busy.current.delete(id);
    if (!mounted.current) return null;
    setDeletingIds((last) => last.filter((other) => other !== id));
    if (!gone) return 'failed' as const;
    setState((last) =>
      last.status === 'ready'
        ? { status: 'ready', rides: last.rides.filter((ride) => ride.id !== id) }
        : last,
    );
    return 'deleted' as const;
  }, []);

  return { state, deletingIds, remove, retry, refused };
}
