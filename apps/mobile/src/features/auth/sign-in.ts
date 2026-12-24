// The SSO calls of 05 §6.1 (steps 3–6 and Sign-out; 08 §5.2, §5.4, §5.7): the authorise URL, opened in the
// system browser's auth session (never a WebView), the callback read with @cousj/schemas, the code
// exchanged once, and Sign out: always in the app, and on the test login server also Keycloak's logout page
// (the student's rule of Sat 28 Nov 2026). Every failure is an errors.* code (lib/errors.ts): nothing of the
// URL, the code, a token or the server's words goes into a result.
import type { Session, SupabaseClient, SupportedStorage } from '@cousj/api-client';
import { parseAuthCallback } from '@cousj/schemas';
import type { AppEnv } from '../../lib/env';
import { EXCHANGE_TIMEOUT_MS, giveUpWith } from '../../lib/exchange-limit';
import type { AppError } from '../../lib/errors';

/** The scopes the app asks for: no offline_access, no Microsoft Graph permission (08 §5.2). */
export const SIGN_IN_SCOPES = 'openid profile email';

/**
 * Sent on every authorise request (05 §6.1 step 3; 08 §5.4 step 2). With Microsoft Entra, Sign out ends the
 * session in the app only (08 §5.7), so Entra may still hold its own session in the phone's browser: its
 * account picker asks who signs in. Keycloak ignores the prompt; the test realm always asks and Sign out
 * opens its logout page there (tools/keycloak/select-account.int.test.ts).
 */
export const SIGN_IN_PROMPT = 'select_account';

/**
 * The prompt of a step-up (05 §6.13; 08 §5.9): the provider asks for the password again, so the new session
 * proves a sign-in made just now (private.session_sso), which the deletion asks for.
 */
export const STEP_UP_PROMPT = 'login';

/** The providers `auth.provider` may name (B03b's app_settings row). */
export type Provider = 'keycloak' | 'azure';

type Auth = Pick<
  SupabaseClient['auth'],
  'signInWithOAuth' | 'exchangeCodeForSession' | 'getSession'
>;

/**
 * GoTrue's authorise URL for the provider, with an S256 PKCE challenge whose verifier supabase-js keeps in
 * LargeSecureStore, and the prompt GoTrue passes on to the provider's authorise endpoint. Nothing is opened
 * here: the caller hands the URL to the system browser.
 */
export async function authorizeUrl(
  auth: Pick<Auth, 'signInWithOAuth'>,
  provider: Provider,
  redirectTo: string,
  prompt = SIGN_IN_PROMPT,
): Promise<string> {
  const { data, error } = await auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      scopes: SIGN_IN_SCOPES,
      // A step-up also forbids an answer from a provider session it already holds (05 §6.13 step 1).
      queryParams: prompt === STEP_UP_PROMPT ? { prompt, max_age: '0' } : { prompt },
    },
  });
  if (error !== null) throw error;
  return data.url;
}

/** Exchanges the callback's code for a session and drops the IdP's provider tokens from it (08 §5.7). */
export async function exchangeCode(
  auth: Pick<Auth, 'exchangeCodeForSession'>,
  code: string,
): Promise<Session> {
  const { data, error } = await auth.exchangeCodeForSession(code);
  if (error !== null) throw error;
  const session: Session = { ...data.session };
  delete session.provider_token;
  delete session.provider_refresh_token;
  return session;
}

/** What the sign-in needs of expo-web-browser: its auth session (Custom Tabs, ASWebAuthenticationSession). */
export interface AuthBrowser {
  openAuthSessionAsync(
    url: string,
    redirectUrl: string,
    options: { preferEphemeralSession: boolean },
  ): Promise<{ type: string; url?: string }>;
}

export type SignInResult = { kind: 'signedIn' } | { kind: 'failed'; error: AppError };

export interface SignInDeps {
  auth: Auth;
  browser: AuthBrowser;
  provider: Provider;
  /** The build's callback, `<scheme>://auth/callback` (05 §6.1 step 2; 01 §7.3). */
  redirectTo: string;
  /** True in the e2e build only, so each run starts with no browser session (05 §6.1 step 4, PLAN F3). */
  ephemeral: boolean;
  /** The provider's prompt; STEP_UP_PROMPT for a step-up, the account picker (SIGN_IN_PROMPT) when left out. */
  prompt?: string;
  /** The browser came back with an answer: the page shows "Signing you in…" while it is read (S0-73). */
  onReturned?: () => void;
}

const failed = (code: AppError['code']): SignInResult => ({ kind: 'failed', error: { code } });

/**
 * A failed Auth call: `network` only when the request never reached a server (auth-js's retryable error
 * with status 0, the fetch threw); a 5xx is retryable for auth-js too (lib/fetch.ts) but is an IdP or Auth
 * error, so `unknown`: S-ERR with Try again (05 M02).
 */
function authFailure(error: unknown): SignInResult {
  const offline =
    error instanceof Error &&
    error.name === 'AuthRetryableFetchError' &&
    (error as Error & { status?: unknown }).status === 0;
  return failed(offline ? 'network' : 'unknown');
}

// A step-up (M61) is running: the member is signed in already, so the shortcut of exchangeOnce (a session exists,
// the code was used) would swallow its code and leave the old session. Counted before the first await, released at the
// end: two overlapping step-ups keep the mark until the last has settled.
let stepUpsRunning = 0;

/** True while a step-up sign-in is open; the callback route then goes back to the page that asked for it. */
export const isStepUpRunning = (): boolean => stepUpsRunning > 0;

/** M02's Sign in: steps 3 to 5 of 05 §6.1; with STEP_UP_PROMPT, the step-up of 05 §6.13. Never throws. */
export async function signIn(deps: SignInDeps): Promise<SignInResult> {
  const stepUp = deps.prompt === STEP_UP_PROMPT;
  if (stepUp) stepUpsRunning += 1;
  try {
    return await signInOnce(deps);
  } finally {
    if (stepUp) stepUpsRunning -= 1;
  }
}

async function signInOnce(deps: SignInDeps): Promise<SignInResult> {
  let url: string;
  try {
    url = await authorizeUrl(deps.auth, deps.provider, deps.redirectTo, deps.prompt);
  } catch (error) {
    return authFailure(error);
  }
  let answer: { type: string; url?: string };
  try {
    answer = await deps.browser.openAuthSessionAsync(url, deps.redirectTo, {
      preferEphemeralSession: deps.ephemeral,
    });
  } catch {
    return failed('unknown');
  }
  // cancel, dismiss, and a browser that is busy or did not come back: the member is back on M02.
  if (answer.type !== 'success') return failed('auth.cancelled');
  deps.onReturned?.();
  return completeCallback(deps.auth, answer.url);
}

// The exchange of each code that is running: on Android the browser's answer and M03's route may hand the
// same URL over at once, and a code is good for one exchange only.
const running = new Map<string, Promise<SignInResult>>();

/** The callback URL, from the browser or from M03's route: step 5 of 05 §6.1, idempotent. Never throws. */
export function completeCallback(auth: Auth, url: unknown): Promise<SignInResult> {
  const callback = parseAuthCallback(url);
  // access_denied or not_eligible from B09's hooks: one generic refusal, with no reason (08 §5.4 step 6).
  if (callback.kind === 'refused') return Promise.resolve(failed('not_eligible'));
  if (callback.kind !== 'code') return Promise.resolve(failed('unknown'));
  const { code } = callback;
  const existing = running.get(code);
  if (existing !== undefined) return existing;
  const attempt = exchangeWithinLimit(auth, code).finally(() => running.delete(code));
  running.set(code, attempt);
  return attempt;
}

/**
 * The exchange, or `timeout` when it has not answered in time: the page is never busy for good. Once it has
 * given up, no exchange starts, and lib/exchange-limit.ts aborts one already out, so no late answer signs in.
 */
async function exchangeWithinLimit(auth: Auth, code: string): Promise<SignInResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const page = new AbortController();
  const limit = new Promise<SignInResult>((resolve) => {
    timer = setTimeout(() => {
      page.abort();
      resolve(failed('timeout'));
    }, EXCHANGE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([exchangeOnce(auth, code, page.signal), limit]);
  } finally {
    clearTimeout(timer);
  }
}

async function exchangeOnce(auth: Auth, code: string, page: AbortSignal): Promise<SignInResult> {
  try {
    // A session already made for this attempt: a second exchange of the used code would only fail.
    if (stepUpsRunning === 0 && (await auth.getSession()).data.session !== null)
      return { kind: 'signedIn' };
    if (page.aborted) return failed('timeout');
    giveUpWith(page);
    await exchangeCode(auth, code);
    return { kind: 'signedIn' };
  } catch (error) {
    return authFailure(error);
  }
}

/** What Sign out needs of the client. */
export interface SignOutClient {
  auth: Pick<SupabaseClient['auth'], 'signOut'>;
  removeAllChannels(): Promise<unknown>;
}

/** The realm's client that GoTrue signs in through (01 §8.2); Keycloak's logout page needs it. */
export const KEYCLOAK_CLIENT_ID = 'cousj-supabase';

/** The app's way back from Keycloak's logout page, under the build's scheme (the realm allows it). */
export const SIGN_OUT_REDIRECT_PATH = 'auth/signed-out';

/** What decides whether Sign out also opens the test server's logout page. */
export interface EndSessionBuild {
  /** `auth.provider` from get_public_config(); null when it is not known. */
  provider: Provider | null;
  appEnv: AppEnv;
  /** EXPO_PUBLIC_IDP_END_SESSION_URL: Keycloak's end-session endpoint, set only on the test server. */
  endSessionUrl: string | undefined;
}

/**
 * Keycloak's logout page for this build, or null (the student's rule of Sat 28 Nov 2026, "B on test server
 * only"): only with Keycloak, only outside the production build, only when the build names the endpoint.
 * No id_token_hint (the app holds no ID token), so Keycloak asks for one confirm tap; client_id and
 * post_logout_redirect_uri bring the browser back to the app. Microsoft Entra keeps the app-only sign-out.
 */
export function endSessionFor(build: EndSessionBuild, redirectTo: string): string | null {
  if (build.provider !== 'keycloak' || build.appEnv === 'production') return null;
  if (build.endSessionUrl === undefined) return null;
  const url = new URL(build.endSessionUrl);
  url.searchParams.set('client_id', KEYCLOAK_CLIENT_ID);
  url.searchParams.set('post_logout_redirect_uri', redirectTo);
  return url.toString();
}

export interface SignOutDeps {
  client: SignOutClient;
  /** The client's session store (LargeSecureStore) and its key (lib/supabase.ts SESSION_STORAGE_KEY). */
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>;
  storageKey: string;
  /** Keycloak's logout page (endSessionFor) in the system browser's auth session; null with Entra. */
  endSession: { browser: AuthBrowser; url: string; redirectTo: string } | null;
  /**
   * The boot gate's re-run, useBoot().retry (M01). Called only when this function removed a stored session
   * itself: auth-js then emits no SIGNED_OUT, so BootProvider would keep the signed-in state (#209).
   */
  rerunBoot: () => Promise<unknown>;
}

/** Starts the boot gate's re-run without waiting for it; its failure cannot undo the sign-out. */
function startBoot(rerunBoot: () => Promise<unknown>): void {
  try {
    rerunBoot().catch(() => undefined);
  } catch {
    // The stored session is gone already; the next boot reads none.
  }
}

// What supabase-js 2.118 stores under the session's key: the session, the user, and the PKCE verifiers of
// its sign-in flows with their index (auth-js lib/helpers.ts). Removed here when supabase-js could not.
const FLOW_ID = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Removes the stored session, its user and the PKCE verifiers. Its answer: whether a session was still
 * stored, which only this removal ended (auth-js emits SIGNED_OUT when it removed it itself, 2.118
 * `_signOut`, even when it then answers an error); a store that cannot be read counts as one.
 */
export async function removeStoredSession(
  store: Pick<SupportedStorage, 'getItem' | 'removeItem'>,
  key: string,
): Promise<boolean> {
  let stored: boolean;
  try {
    stored = (await store.getItem(key)) !== null;
  } catch {
    stored = true;
  }
  const index = `${key}-flows-code-verifier`;
  let flows: unknown;
  try {
    flows = JSON.parse((await store.getItem(index)) ?? '[]');
  } catch {
    flows = [];
  }
  const ids = Array.isArray(flows)
    ? flows.filter((id): id is string => typeof id === 'string' && FLOW_ID.test(id))
    : [];
  const keys = [key, `${key}-user`, `${key}-code-verifier`];
  for (const id of ids) keys.push(`${key}-flow-${id}-code-verifier`);
  for (const name of [...keys, index]) await store.removeItem(name);
  return stored;
}

/**
 * Sign out (05 §6.1; 08 §5.7). The session always ends in the app: GoTrue ends this session's refresh
 * token when it can be reached, and supabase-js removes the stored session; when supabase-js answers an
 * error (an expired access token whose refresh cannot reach GoTrue returns before anything is removed,
 * auth-js 2.118), the session's key and ciphertext are removed here and the boot gate is run again, since
 * auth-js emits no SIGNED_OUT for that removal (#209). Then, on the test server only, the
 * app opens Keycloak's logout page, so the next persona gets a clean sign-in form; a cancelled or failed
 * page changes nothing, the app is already signed out. With Microsoft Entra the provider's session stays in
 * the phone's browser, so Sign out does not protect a phone shared with someone else. The push token, the
 * query cache and the user's preferences join with their steps.
 */
export async function signOut(deps: SignOutDeps): Promise<void> {
  try {
    await deps.client.removeAllChannels();
  } catch {
    // A closed socket must not keep the member signed in.
  }
  let ended: boolean;
  try {
    ended = (await deps.client.auth.signOut({ scope: 'local' })).error === null;
  } catch {
    ended = false;
  }
  // No SIGNED_OUT follows a removal made here, so the gate is run here, as SIGNED_OUT would have (05 §6.1).
  if (!ended && (await removeStoredSession(deps.store, deps.storageKey))) startBoot(deps.rerunBoot);
  if (deps.endSession === null) return;
  const { browser, url, redirectTo } = deps.endSession;
  try {
    await browser.openAuthSessionAsync(url, redirectTo, { preferEphemeralSession: false });
  } catch {
    // The app is signed out already; the logout page only clears the test server's own session.
  }
}
