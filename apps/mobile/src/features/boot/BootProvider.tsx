// The boot gate's provider (05 §6.1, M01; B24): reads the session, runs the boot runner and gives the state to
// useBoot(). The session is supabase-js's getSession(): a session is `present`; none is `none`; a stored one
// whose refresh the server refused is `expired` (M01's auth.session_expired). A running client answers that
// refusal as no session with an error, after it removed the session and emitted SIGNED_OUT: that SIGNED_OUT's
// re-run then reads no session and no error, so the refusal marks the session dropped. At a cold start
// auth-js 2.118 refreshes inside initialize() instead: it removes the session, emits SIGNED_OUT and swallows
// the error, so getSession() answers no session and no error; a SIGNED_OUT before the first getSession()
// answered marks that. A SIGNED_IN before it answered is auth-js replaying a valid stored session, which
// that first read reads anyway: it does not run the boot again. The listener is in place before the
// first read only while this provider makes the app's client (getSupabase() on first use). A refresh that
// found no network (auth-js's AuthRetryableFetchError) keeps the session in storage, so it stays `present` and
// the runner's own `network` reading routes on the account_state_cache. The session read has M01's 10 s
// limit: a read that never answers is `unreachable`, unless the app knows by then that it is offline
// (lib/connection.ts): with an expired access token and no network, auth-js retries the refresh for longer than
// the limit, and the stored session is not lost, so the runner routes on the account_state_cache (05 §9.1).
// Otherwise `online` is true (a network-state library would be a new dependency) and the runner finds offline
// itself.
// onAuthStateChange's SIGNED_IN and SIGNED_OUT run the boot again (05 §6.1 "Any time"); a run that a newer
// one superseded is dropped.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { clearOfflineCards, pruneOfflineCards } from '../offline-card';
import { Platform } from 'react-native';
import { getBuildInfo } from '../../lib/buildInfo';
import { getConnection } from '../../lib/connection';
import { getSupabase } from '../../lib/supabase';
import type { CacheStore } from './account-cache';
import type { BootInput, BootState } from './boot-machine';
import { runBoot, type BootClient } from './boot-runner';
import { BOOT_TIMEOUT_MS } from './public-config';

/** The part of the Supabase client the boot gate uses: the boot runner's RPCs and the auth session. */
export type BootSessionClient = BootClient & {
  auth: {
    getSession(): Promise<{ data: { session: unknown }; error: { name: string } | null }>;
    onAuthStateChange(callback: (event: string, session: unknown) => void): {
      data: { subscription: { unsubscribe(): void } };
    };
  };
};

export interface BootValue {
  /** null while the boot runs (M01's splash). */
  state: BootState | null;
  /**
   * M01's Try again: runs the boot again. Its answer is the state that run gave, or null when a newer run
   * superseded it, so a page that changed the account (M06's Continue) moves on only once the gate knows.
   */
  retry: () => Promise<BootState | null>;
  /**
   * Runs the boot again behind the screen the member is on, for account.changed (05 §6.1 "Any time", §8): no
   * splash, and a run that cannot reach the server leaves the state as it was.
   */
  recheck: () => void;
}

const BootContext = createContext<BootValue | null>(null);

/** The events after which the boot runs again (05 §6.1). */
const RERUN_EVENTS = new Set(['SIGNED_IN', 'SIGNED_OUT']);

type SessionAnswer = Awaited<ReturnType<BootSessionClient['auth']['getSession']>>;

/** `dropped`: auth-js removed a stored session (its refresh refused), so none is `expired`. */
function sessionKind({ data, error }: SessionAnswer, dropped: boolean): BootInput['session'] {
  if (data.session !== null) return 'present';
  if (error === null) return dropped ? 'expired' : 'none';
  return error.name === 'AuthRetryableFetchError' ? 'present' : 'expired';
}

/** The work's answer, or undefined once M01's 10 s pass first. */
async function withinLimit<T>(work: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), BOOT_TIMEOUT_MS);
  });
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

function readBuild(): BootInput['build'] {
  // A build that reports no version is too old for decideBoot (isBelow): it is never let through.
  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    version: getBuildInfo().version ?? '',
  };
}

export interface BootProviderProps {
  children: ReactNode;
  /** The app's Supabase client when left out. */
  client?: BootSessionClient;
  /** AsyncStorage when left out. */
  cache?: CacheStore;
}

export function BootProvider({ children, client, cache }: BootProviderProps) {
  const [state, setState] = useState<BootState | null>(null);
  const latest = useRef(0);
  /** The newest run that is not quiet, and the newest run whose state is up. */
  const latestLoud = useRef(0);
  const shown = useRef(0);
  const source = useRef<BootSessionClient | undefined>(client);
  /**
   * The first getSession() has answered; before it, SIGNED_OUT is auth-js dropping a stored session and
   * SIGNED_IN is auth-js replaying it.
   */
  const answered = useRef(false);
  const dropped = useRef(false);

  const run = useCallback(
    async (quiet?: boolean) => {
      latest.current += 1;
      const id = latest.current;
      if (!quiet) latestLoud.current = id;
      source.current ??= getSupabase();
      const boot = source.current;
      let next: BootState;
      try {
        const read = boot.auth.getSession();
        void read
          .finally(() => {
            answered.current = true;
          })
          .catch(() => undefined);
        const answer = await withinLimit(read);
        // Only a stored session keeps getSession() waiting on the network; one auth-js dropped is over.
        const waiting = answer === undefined && getConnection().offline;
        const kept = dropped.current ? 'expired' : 'present';
        const session =
          answer !== undefined ? sessionKind(answer, dropped.current) : waiting ? kept : undefined;
        // A refusal answered here was a removal too (its SIGNED_OUT's re-run reads none): keep it expired.
        if (session === 'expired') dropped.current = true;
        next =
          session === undefined
            ? { kind: 'unreachable' }
            : await runBoot({
                client: boot,
                session,
                online: !waiting,
                build: readBuild(),
                cache,
              });
      } catch {
        next = { kind: 'unreachable' };
      }
      // A newer run supersedes this one, but a quiet run only once it has a state to show: one that cannot reach
      // the server says nothing, and the run under way (a SIGNED_OUT's) must still land.
      if (id < latestLoud.current || id < shown.current) return null;
      if (quiet && next.kind === 'unreachable') return null;
      shown.current = id;
      setState(next);
      return next;
    },
    [cache],
  );

  useEffect(() => {
    source.current ??= getSupabase();
    void run();
    // 05 §9.3: a past trip's card is deleted, not only hidden.
    void pruneOfflineCards(new Date());
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const { data } = source.current.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' && !answered.current) dropped.current = true;
      if (event === 'SIGNED_IN') dropped.current = false;
      // Every way a session ends, a refused refresh included, takes the offline cards with it (05 §9.3).
      if (event === 'SIGNED_OUT') void clearOfflineCards();
      if (!RERUN_EVENTS.has(event) || (event === 'SIGNED_IN' && !answered.current)) return;
      // Out of the auth callback first: supabase-js holds its lock while it calls it, and the run reads the
      // session again (supabase-js's own advice for onAuthStateChange).
      const timer = setTimeout(() => {
        timers.delete(timer);
        void run();
      }, 0);
      timers.add(timer);
    });
    return () => {
      for (const timer of timers) clearTimeout(timer);
      data.subscription.unsubscribe();
    };
  }, [run]);

  const retry = useCallback(() => {
    setState(null);
    return run();
  }, [run]);

  const recheck = useCallback(() => {
    void run(true);
  }, [run]);

  const value = useMemo(() => ({ state, retry, recheck }), [state, retry, recheck]);
  return <BootContext.Provider value={value}>{children}</BootContext.Provider>;
}

/** The boot state and M01's Try again. */
export function useBoot(): BootValue {
  const value = useContext(BootContext);
  if (value === null) throw new Error('useBoot must be used inside BootProvider');
  return value;
}
