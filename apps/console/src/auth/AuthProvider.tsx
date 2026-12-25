// The console's AuthProvider (design 06 §4.2, §4.3, §4.4; R-5; 08 §5.7). It sits outside the router, holds the
// sign-in's moving parts and gives the pages four calls: signIn (PKCE, at the IdP the build's public config
// names), completeSignIn (the callback's code exchange), startStaffSession (whoami, then the audited session
// start) and endLocal (this tab's sign-out). The session itself stays inside supabase-js, in memory through
// consoleAuthStorage; what the provider keeps for the pages is only the staff member's own whoami answer and
// the start time of the staff session. The provider's tokens are never read here: completeSignIn drops the
// exchange's answer, and the auth listener reads only the event's name, never its session. Nothing is logged.
import {
  adminSessionStart,
  adminWhoami,
  type SessionStartClient,
  type StaffWhoami,
  type WhoamiClient,
} from '@cousj/api-client';
import { useQueryClient } from '@tanstack/react-query';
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
import type { ConsoleClient } from '../api/client';
import { AUTH_STORAGE_KEY, type ConsoleAuthStorage } from './consoleAuthStorage';

/** The part of the console's client the provider uses. */
export interface AuthClient {
  rpc: WhoamiClient['rpc'] & SessionStartClient['rpc'];
  auth: Pick<
    ConsoleClient['auth'],
    'signInWithOAuth' | 'exchangeCodeForSession' | 'signOut' | 'onAuthStateChange' | 'mfa'
  >;
}

/** The IdPs `auth.provider` may name (design 01 class C4). */
export type SignInProvider = 'keycloak' | 'azure';

/** The callback's code exchange: a session, the verifier gone (another tab), or any other failure. */
export type ExchangeOutcome = 'signed_in' | 'verifier_missing' | 'failed';

/** Where 06 §4.2 step 5 sends the member: the Overview, /no-access (two causes), /mfa, or a failed sign-in. */
export type StaffOutcome = 'ready' | 'not_staff' | 'restricted' | 'mfa_required' | 'failed';

/** What the MFA page needs to begin: a new factor to enrol (the QR code and the key), or one to answer. */
export type MfaStart =
  | { kind: 'enroll'; factorId: string; qrCode: string; secret: string }
  | { kind: 'challenge'; factorId: string }
  | { kind: 'failed' };

/** A TOTP code's outcome: accepted, refused by GoTrue (wrong or stale), or any other fault. */
export type MfaVerify = 'verified' | 'rejected' | 'failed';

/** Why the last session ended (06 §4.4): the codes the sign-in page reads in `?reason=`. */
export type EndReason = 'idle' | 'expired' | 'signed_out' | 'denied';

export interface AuthContextValue {
  /** Starts the sign-in; the browser leaves for the IdP. False when it could not start. */
  signIn: (provider: SignInProvider) => Promise<boolean>;
  /** Finishes the callback: no code means the IdP sent an error. The PKCE verifiers are cleared whatever happens. */
  completeSignIn: (code: string | null) => Promise<ExchangeOutcome>;
  /**
   * whoami, then (when the member is active staff who passed MFA) the audited session start. For `not_staff` and
   * `restricted` the caller signs this tab out (06 §4.2 step 5); a call that a sign-out overtook returns `failed`.
   */
  startStaffSession: () => Promise<StaffOutcome>;
  /** 06 §4.5: the member's verified TOTP factor to answer, else a new factor to enrol (an unverified one is removed). */
  beginMfa: () => Promise<MfaStart>;
  /** Challenges the factor and verifies the code; the answer's session is not read. */
  verifyMfa: (factorId: string, code: string) => Promise<MfaVerify>;
  /**
   * This tab's sign-out: the session, the verifiers, the query cache and who they were. The reason (when given) is
   * held until the next sign-in starts, so the route guard's redirect to /login carries it whichever redirect wins.
   */
  endLocal: (reason?: EndReason) => Promise<void>;
  /** Why the last session ended, until the next sign-in starts. */
  endReason: EndReason | null;
  /** The staff member's whoami, once known and not refused. */
  staff: StaffWhoami | null;
  /** When the staff session started on the server (06 §4.4's absolute lifetime). */
  startedAt: string | null;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

/** The limit of each staff call; the app's boot read has the same (public-config.ts). */
export const STAFF_CALL_TIMEOUT_MS = 10_000;

const SCOPES = 'openid profile email';
const VERIFIER_MISSING = 'AuthPKCECodeVerifierMissingError';

async function within<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const limit = new AbortController();
  const timer = setTimeout(() => {
    limit.abort();
  }, STAFF_CALL_TIMEOUT_MS);
  try {
    return await run(limit.signal);
  } finally {
    clearTimeout(timer);
  }
}

export function AuthProvider({
  client,
  storage,
  children,
}: {
  client: AuthClient;
  storage: ConsoleAuthStorage;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [staff, setStaff] = useState<StaffWhoami | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [endReason, setEndReason] = useState<EndReason | null>(null);
  // Bumped by every sign-out and every new staff call: a staff call that finishes after that is stale and
  // keeps nothing, so a late answer never brings back a member who has signed out.
  const generation = useRef(0);

  useEffect(() => {
    // Only the event's name is read: its session carries the provider's tokens too (06 §4.3).
    const { data } = client.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        generation.current += 1;
        // Another tab, or a refresh that failed: the cache holds the member's data too.
        queryClient.clear();
        setStaff(null);
        setStartedAt(null);
      }
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, [client, queryClient]);

  const signIn = useCallback(
    async (provider: SignInProvider) => {
      try {
        const { error } = await client.auth.signInWithOAuth({
          provider,
          options: { redirectTo: `${window.location.origin}/auth/callback`, scopes: SCOPES },
        });
        if (error === null) return true;
      } catch {
        // Treated as a refusal below.
      }
      // supabase-js may have written a verifier before it failed: nothing waits for a callback here.
      storage.clearVerifiers();
      return false;
    },
    [client, storage],
  );

  const completeSignIn = useCallback(
    async (code: string | null): Promise<ExchangeOutcome> => {
      try {
        if (code === null) return 'failed';
        // The answer is not read: its session holds the provider's tokens (08 §5.7).
        const { error } = await client.auth.exchangeCodeForSession(code);
        if (error === null) return 'signed_in';
        return error.name === VERIFIER_MISSING ? 'verifier_missing' : 'failed';
      } catch {
        return 'failed';
      } finally {
        storage.clearVerifiers();
      }
    },
    [client, storage],
  );

  const startStaffSession = useCallback(async (): Promise<StaffOutcome> => {
    const mine = ++generation.current;
    const stale = () => mine !== generation.current;
    setStaff(null);
    setStartedAt(null);
    setEndReason(null);
    try {
      const who = await within((signal) => adminWhoami(client, signal));
      if (stale() || who.error !== null) return 'failed';
      const me = who.data;
      if (me.roles.length === 0) return 'not_staff';
      if (me.accountStatus !== 'active') return 'restricted';
      if (me.mfa.required && me.aal === 'aal1') {
        setStaff(me);
        return 'mfa_required';
      }
      const started = await within((signal) => adminSessionStart(client, signal));
      if (stale()) return 'failed';
      if (started.error !== null) {
        // The server decides: a factor removed since whoami, or a role lost.
        if (started.error.code === 'mfa_required') {
          setStaff(me);
          return 'mfa_required';
        }
        return started.error.code === 'forbidden' ? 'not_staff' : 'failed';
      }
      setStaff(me);
      setStartedAt(started.data.startedAt);
      return 'ready';
    } catch {
      return 'failed';
    }
  }, [client]);

  const beginMfa = useCallback(async (): Promise<MfaStart> => {
    try {
      const listed = await client.auth.mfa.listFactors();
      if (listed.error !== null) return { kind: 'failed' };
      const totp = listed.data.all.filter((factor) => factor.factor_type === 'totp');
      const verified = totp.find((factor) => factor.status === 'verified');
      if (verified !== undefined) return { kind: 'challenge', factorId: verified.id };
      for (const factor of totp) {
        const removed = await client.auth.mfa.unenroll({ factorId: factor.id });
        if (removed.error !== null) return { kind: 'failed' };
      }
      const enrolled = await client.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'CoUSJ console',
      });
      if (enrolled.error !== null) return { kind: 'failed' };
      const { id, totp: key } = enrolled.data;
      return { kind: 'enroll', factorId: id, qrCode: key.qr_code, secret: key.secret };
    } catch {
      return { kind: 'failed' };
    }
  }, [client]);

  const verifyMfa = useCallback(
    async (factorId: string, code: string): Promise<MfaVerify> => {
      try {
        // Only the error is read: the answer carries a new session.
        const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code });
        if (error === null) return 'verified';
        return error.code === 'mfa_verification_failed' ||
          error.code === 'mfa_verification_rejected'
          ? 'rejected'
          : 'failed';
      } catch {
        return 'failed';
      }
    },
    [client],
  );

  // The tab forgets the session before the sign-out request goes out and again when it settles: a server that
  // never answers must not leave the member's data in the cache or the staff snapshot behind. supabase-js keeps
  // the session when its own sign-out stops early (an expired token whose refresh cannot reach the server, or a
  // call that never answers), and it would refresh that session once the network is back. So the stored session
  // is removed here as well, after the request had its turn (it needs the token to revoke) but never later than
  // the staff calls' limit.
  const endLocal = useCallback(
    async (reason?: EndReason) => {
      generation.current += 1;
      // Held for the route guard, which sees "no session" in the same render as the timers that ended it.
      setEndReason(reason ?? null);
      const forget = () => {
        storage.clearVerifiers();
        storage.removeItem(AUTH_STORAGE_KEY);
        queryClient.clear();
        setStaff(null);
        setStartedAt(null);
      };
      storage.clearVerifiers();
      queryClient.clear();
      setStaff(null);
      setStartedAt(null);
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          client.auth.signOut({ scope: 'local' }),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, STAFF_CALL_TIMEOUT_MS);
          }),
        ]);
      } catch {
        // The tab has forgotten the session whatever the server said.
      } finally {
        clearTimeout(timer);
        forget();
      }
    },
    [client, storage, queryClient],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      signIn,
      completeSignIn,
      startStaffSession,
      beginMfa,
      verifyMfa,
      endLocal,
      endReason,
      staff,
      startedAt,
    }),
    [
      signIn,
      completeSignIn,
      startStaffSession,
      beginMfa,
      verifyMfa,
      endLocal,
      endReason,
      staff,
      startedAt,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === null) throw new Error('useAuth needs an AuthProvider');
  return value;
}
