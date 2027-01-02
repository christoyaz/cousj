// The own profile's data hooks (B26; 05 M15, M44, §7.2, §7.3, §7.4). useMyProfile() reads get_my_profile
// (`['me','profile']`) for M15 and M44: loading, then ready with the profile exactly as @cousj/schemas parsed it,
// or the error as an AppError; retry() reads it again, and the error stays with `retrying` until the answer
// comes. useSaveMyProfile() writes update_my_profile for M44's Save: busy while it runs, a second tap ignored,
// and the saved profile, which the RPC answers, handed to every mounted useMyProfile (05 §7.3: the returned read
// model, no refetch), so M15 shows the new faculty. Each call has the 10 s limit: at 10 s it is aborted and is
// `timeout`, even when the client never settles. A read is aborted on unmount; a write is not, since the server
// may already have saved it. A client that throws, or the app's client failing to start, is `unknown`. React Query is not in the app (a new dependency
// is the student's), so these are plain React hooks. No role is ever read: the parsed profile has none. The
// profile holds the member's own e-mail: never log it.
import {
  getMyProfile,
  updateMyProfile,
  type MyProfileClient,
  type MyProfileUpdate,
  type ReadError,
  type RpcResult,
  type UpdateMyProfileClient,
} from '@cousj/api-client';
import type { MyProfile } from '@cousj/schemas';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppError } from '../../lib/errors';
import { getSupabase } from '../../lib/supabase';

export type { MyProfile, MyProfileUpdate };

/** The limit of one read or write (05 §7.4's `timeout`). */
export const PROFILE_TIMEOUT_MS = 10_000;

/** 05 §7.2: `['me','profile']` is stale after 5 minutes. */
export const PROFILE_STALE_MS = 5 * 60_000;

export type MyProfileState =
  | { kind: 'loading' }
  /** `retrying`: retry() is reading again, so Try again shows busy. */
  | { kind: 'error'; error: AppError; retrying: boolean }
  | { kind: 'ready'; profile: MyProfile };

export interface MyProfileQuery {
  state: MyProfileState;
  /** Reads the profile again; ignored while a read runs. */
  retry(): void;
  /** Reads again when what is shown is over PROFILE_STALE_MS old; a failed read keeps it (05 §7.2). */
  refresh?: () => void;
}

export interface SaveMyProfile {
  busy: boolean;
  /** The last save's error, cleared when a new save starts. */
  error: AppError | null;
  /** The saved profile, or null: an error (see `error`), or a tap while a save runs, which sends nothing. */
  save(update: MyProfileUpdate): Promise<MyProfile | null>;
}

type Outcome = { profile: MyProfile; error: null } | { profile: null; error: AppError };

const failed = (error: AppError): Outcome => ({ profile: null, error });

const TIMEOUT: AppError = { code: 'timeout', params: {} };
const UNKNOWN: AppError = { code: 'unknown', params: {} };

/** The code and the detail's values; the hint and the HTTP status stay behind. */
function appError({ code, params }: ReadError): AppError {
  return { code, params: { ...params } };
}

/**
 * One call under the limit: aborted and `timeout` at 10 s, `unknown` when the client throws. An abort from
 * the caller (an unmount) ends the wait at once too, so no timer outlives the screen.
 */
async function withinLimit(
  call: (signal: AbortSignal) => Promise<RpcResult<MyProfile>>,
  controller: AbortController,
): Promise<Outcome> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<Outcome>((resolve) => {
    const end = () => resolve(failed(TIMEOUT));
    controller.signal.addEventListener('abort', end, { once: true });
    timer = setTimeout(() => {
      controller.abort();
      end();
    }, PROFILE_TIMEOUT_MS);
  });
  const answer = (async (): Promise<Outcome> => {
    try {
      const result = await call(controller.signal);
      return result.error === null
        ? { profile: result.data, error: null }
        : failed(appError(result.error));
    } catch {
      return failed(UNKNOWN);
    }
  })();
  try {
    return await Promise.race([answer, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** The mounted useMyProfile hooks, each told of a saved profile. */
const savedListeners = new Set<(profile: MyProfile) => void>();

/** A photo was saved or removed (M45): every mounted useMyProfile shows it without reading again. */
export function profilePhotoChanged(profile: MyProfile, hasPhoto: boolean): void {
  for (const listener of savedListeners) listener({ ...profile, hasPhoto });
}

/** The member's own profile (M15, M44). The app's client when `client` is left out. */
export function useMyProfile(client?: MyProfileClient): MyProfileQuery {
  const [state, setState] = useState<MyProfileState>({ kind: 'loading' });
  const source = useRef(client);
  /** The read on its way; an answer whose controller is no longer this one is dropped. */
  const running = useRef<AbortController | null>(null);
  /** When the shown profile was read; null while none is shown. */
  const readAt = useRef<number | null>(null);

  const read = useCallback(() => {
    const controller = new AbortController();
    running.current = controller;
    void withinLimit(
      (signal) => getMyProfile((source.current ??= getSupabase()), signal),
      controller,
    ).then((outcome) => {
      if (running.current !== controller) return;
      running.current = null;
      if (outcome.error === null) readAt.current = Date.now();
      setState((last) => {
        if (outcome.error === null) return { kind: 'ready', profile: outcome.profile };
        return last.kind === 'ready'
          ? last
          : { kind: 'error', error: outcome.error, retrying: false };
      });
    });
  }, []);

  useEffect(() => {
    read();
    const onSaved = (profile: MyProfile) => {
      running.current?.abort();
      running.current = null;
      readAt.current = Date.now();
      setState({ kind: 'ready', profile });
    };
    savedListeners.add(onSaved);
    return () => {
      savedListeners.delete(onSaved);
      running.current?.abort();
      running.current = null;
    };
  }, [read]);

  const retry = useCallback(() => {
    if (running.current !== null) return;
    setState((last) => (last.kind === 'error' ? { ...last, retrying: true } : last));
    read();
  }, [read]);

  const refresh = useCallback(() => {
    if (running.current !== null || readAt.current === null) return;
    if (Date.now() - readAt.current >= PROFILE_STALE_MS) read();
  }, [read]);

  return { state, retry, refresh };
}

/** M44's Save: update_my_profile with both fields (a null clears one). The app's client when left out. */
export function useSaveMyProfile(client?: UpdateMyProfileClient): SaveMyProfile {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);
  const source = useRef(client);
  const saving = useRef(false);

  const save = useCallback(async (update: MyProfileUpdate): Promise<MyProfile | null> => {
    if (saving.current) return null;
    saving.current = true;
    setBusy(true);
    setError(null);
    const outcome = await withinLimit(
      (signal) => updateMyProfile((source.current ??= getSupabase()), update, signal),
      new AbortController(),
    );
    saving.current = false;
    if (outcome.error === null) {
      for (const listener of savedListeners) listener(outcome.profile);
    }
    // After M44 closed, React drops these (no warning since React 18), so no guard is needed.
    setBusy(false);
    setError(outcome.error);
    return outcome.profile;
  }, []);

  return { busy, error, save };
}
