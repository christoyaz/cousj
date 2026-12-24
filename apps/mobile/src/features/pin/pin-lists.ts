// M17's two lists (05 M17: Common spots and Recent), read when the picker opens, each once, each under 05 §4.4's
// 10 s limit: list_places for the campus in the link (once it is an active one) and get_my_recent_pins. They are
// optional tools: a failed, malformed or empty read is silent and shows no section, and the map and the tap still
// work. A read that failed is read again twice, a few seconds apart (B36, DS-09 walk), so the lists appear after one
// blip. The recent points are personal data: state only, never logged.
import type { Place, RecentPin, RpcResult } from '@cousj/api-client';
import { useCallback, useEffect, useState } from 'react';
import { useReadAgainAfterFailure } from '../../lib/retry-read';

export const LIST_READ_LIMIT_MS = 10_000;

export type PlacesReader = (
  campusId: string,
  signal: AbortSignal,
) => Promise<RpcResult<readonly Place[]>>;
export type RecentReader = (signal: AbortSignal) => Promise<RpcResult<readonly RecentPin[]>>;

const NONE: readonly never[] = [];

/** Reads once while `key` holds (a change of key reads again, so does each try after a failure); [] until it answers. */
function useList<T>(
  read: (signal: AbortSignal) => Promise<RpcResult<readonly T[]>>,
  key: string | null,
): readonly T[] {
  const [items, setItems] = useState<{ key: string; list: readonly T[] } | null>(null);
  // The try of `key` that last failed, for the wait before the next one.
  const [failed, setFailed] = useState<{ key: string; at: number } | null>(null);
  const tries = useReadAgainAfterFailure(
    failed !== null && failed.key === key ? failed.at : null,
    key ?? '',
  );
  useEffect(() => {
    if (key === null) return undefined;
    let live = true;
    const controller = new AbortController();
    const limit = setTimeout(() => controller.abort(), LIST_READ_LIMIT_MS);
    void read(controller.signal)
      .then((result) => {
        if (!live) return;
        if (result.error === null) {
          setItems({ key, list: result.data });
          setFailed(null);
        } else {
          setFailed({ key, at: tries });
        }
      })
      .catch(() => {
        if (live) setFailed({ key, at: tries });
      })
      .finally(() => clearTimeout(limit));
    return () => {
      live = false;
      clearTimeout(limit);
      controller.abort();
    };
  }, [read, key, tries]);
  return items !== null && items.key === key ? items.list : NONE;
}

/**
 * Common spots of `campusId` (none is read while it is null) and the member's recent pins (none is read while
 * `recentEnabled` is false). The readers must be stable (module-level), or the lists are read again.
 */
export function usePinLists(
  readPlaces: PlacesReader,
  readRecent: RecentReader,
  campusId: string | null,
  recentEnabled: boolean,
): { places: readonly Place[]; recent: readonly RecentPin[] } {
  const readCampus = useCallback(
    (signal: AbortSignal) => readPlaces(campusId ?? '', signal),
    [readPlaces, campusId],
  );
  const places = useList(readCampus, campusId);
  const recent = useList(readRecent, recentEnabled ? 'recent' : null);
  return { places, recent };
}
