// The photo's calls (05 M45, review-log X1-8 to X1-10). usePhotoWrites() chooses and uploads, or removes;
// usePhotoLink() gives the 10-minute link of a photo the server lets this member see. Links are kept in memory
// only, until a minute before they end, and dropped after a change: never stored, never logged.
import { getPhotoLink, removePhoto, uploadPhoto, type PhotoOwner } from '@cousj/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';
import { withinLimit } from '../../lib/within-limit';
import { pickPhoto } from './pick';

const EARLY_MS = 60_000;
/** Longer than the 10 s of other calls (05 §7.4): a picture on a slow network takes longer. */
const UPLOAD_MS = 60_000;

const links = new Map<string, { url: string; until: number }>();
const readers = new Set<() => void>();
/** Counts the drops, so that a link asked for before one is never kept after it. */
let drops = 0;

/** Drops every kept link and has the shown ones read again (a new or removed photo, another member signing in). */
export function forgetPhotoLinks(): void {
  drops += 1;
  links.clear();
  for (const read of readers) read();
}

let watching = false;

/** From the first link on: a sign-out drops every kept link, so that another member starts with none. */
function watchSignOut(): void {
  if (watching) return;
  const auth = (getSupabase() as { auth?: ReturnType<typeof getSupabase>['auth'] }).auth;
  if (auth === undefined) return;
  watching = true;
  auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') forgetPhotoLinks();
  });
}

/** The link to `owner`'s photo, or null (no owner given, not read yet, or not one the server gives). */
export function usePhotoLink(owner: PhotoOwner | null): string | null {
  const memberId = owner?.memberId;
  const tripId = owner?.tripId;
  const key = owner === null ? null : `${memberId ?? ''}/${tripId ?? ''}`;
  const [turn, setTurn] = useState(0);
  const [got, setGot] = useState<{ key: string; url: string } | null>(null);

  useEffect(() => {
    const read = () => setTurn((count) => count + 1);
    readers.add(read);
    return () => void readers.delete(read);
  }, []);

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    let live = true;
    const whose: PhotoOwner =
      memberId === undefined
        ? { tripId: tripId ?? '' }
        : { memberId, ...(tripId === undefined ? {} : { tripId }) };
    const read = async (): Promise<string | null> => {
      const kept = links.get(key);
      if (kept !== undefined && kept.until > Date.now()) return kept.url;
      watchSignOut();
      const asked = drops;
      const result = await withinLimit(
        (signal) => getPhotoLink(getSupabase(), whose, signal),
        controller,
      );
      if (result.error !== null || asked !== drops) return null;
      const until = Date.parse(result.data.expiresAt) - EARLY_MS;
      links.set(key, { url: result.data.url, until });
      return result.data.url;
    };
    void read().then((url) => {
      if (live) setGot(url === null ? null : { key, url });
    });
    return () => {
      live = false;
      controller.abort();
    };
  }, [key, memberId, tripId, turn]);

  return got !== null && got.key === key ? got.url : null;
}

export type PhotoOutcome = 'saved' | 'removed' | 'cancelled' | 'failed';

export interface PhotoWrites {
  busy: boolean;
  error: AppError | null;
  choose: () => Promise<PhotoOutcome>;
  remove: () => Promise<PhotoOutcome>;
}

const UNKNOWN: AppError = { code: 'unknown', params: {} };

export function usePhotoWrites(): PhotoWrites {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const running = useRef(false);

  const run = useCallback(async (write: () => Promise<PhotoOutcome | AppError>) => {
    if (running.current) return 'cancelled' as const;
    running.current = true;
    setBusy(true);
    setError(null);
    let outcome: PhotoOutcome | AppError;
    try {
      outcome = await write();
    } catch {
      outcome = UNKNOWN;
    }
    running.current = false;
    setBusy(false);
    if (typeof outcome !== 'string') {
      setError(outcome);
      return 'failed' as const;
    }
    if (outcome !== 'cancelled') forgetPhotoLinks();
    return outcome;
  }, []);

  const choose = useCallback(
    () =>
      run(async () => {
        const picked = await pickPhoto();
        if (picked === null) return 'cancelled';
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), UPLOAD_MS);
          const result = await uploadPhoto(getSupabase(), picked.part, controller.signal).finally(
            () => clearTimeout(timer),
          );
          return result.error === null
            ? 'saved'
            : { code: result.error.code, params: { ...result.error.params } };
        } finally {
          picked.discard();
        }
      }),
    [run],
  );

  const remove = useCallback(
    () =>
      run(async () => {
        const result = await withinLimit(
          (signal) => removePhoto(getSupabase(), signal),
          new AbortController(),
        );
        return result.error === null
          ? 'removed'
          : { code: result.error.code, params: { ...result.error.params } };
      }),
    [run],
  );

  return { busy, error, choose, remove };
}
