// The ports of M61's flow (delete-account.ts; B43): the app's own request, the step-up sign-in and the local wipe.
// The sign-in is the one of M02 with the provider's `login` prompt (05 §6.13), run in the system browser; the
// wipe is the restricted page's Sign out (sharing ended, push token removed, the stored session gone).
import {
  requestAccountDeletion,
  type DeletionRequest,
  type ReadError,
  type RpcResult,
} from '@cousj/api-client';
import * as WebBrowser from 'expo-web-browser';
import { getSupabase } from '../../lib/supabase';
import { STEP_UP_PROMPT, signIn, signInBuild } from '../auth';
import { readPublicConfig } from '../boot';
import { signOutHere } from '../restricted';
import type { DeleteDeps, StepUpResult } from './delete-account';
import { PRIVACY_TIMEOUT_MS } from './queries';

const UNKNOWN: ReadError = { code: 'unknown', params: {}, hint: null };

async function send(): Promise<RpcResult<DeletionRequest>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PRIVACY_TIMEOUT_MS);
  try {
    return await requestAccountDeletion(getSupabase(), controller.signal);
  } catch {
    return { data: null, error: UNKNOWN };
  } finally {
    clearTimeout(timer);
  }
}

const NO_ANSWER: ReadError = { code: 'network', params: {}, hint: null, status: 0 };

async function sessionUser(): Promise<string | null> {
  try {
    const { data } = await getSupabase().auth.getSession();
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

export function deleteAccountDeps(): DeleteDeps {
  // The account that started this flow: every request is for it, whatever a step-up did to the session in between, even
  // when the step-up's own check of the session could not be read (a request must never act for another account).
  let pinned: string | null = null;
  async function request(): Promise<RpcResult<DeletionRequest>> {
    const user = await sessionUser();
    if (user === null) return { data: null, error: NO_ANSWER };
    pinned ??= user;
    if (user !== pinned) return { data: null, error: UNKNOWN };
    return send();
  }
  async function stepUp(): Promise<StepUpResult> {
    const provider = (await readPublicConfig(getSupabase()))?.provider ?? null;
    const build = signInBuild();
    // Who is signed in now: the sign-in again must give the same account back (05 §6.13 step 2).
    const before = pinned ?? (await sessionUser());
    if (provider === null || build === null || before === null) {
      return { kind: 'failed', error: NO_ANSWER };
    }
    const result = await signIn({
      auth: getSupabase().auth,
      browser: WebBrowser,
      provider,
      redirectTo: build.redirectTo,
      ephemeral: build.ephemeral,
      prompt: STEP_UP_PROMPT,
    });
    // Whatever the answer, if another account holds the session now the server would act for it: nothing is requested.
    // The page says why, then signs out (a sign-out here would send the member to M02 before it could).
    const after = await sessionUser();
    if (after !== null && after !== before) return { kind: 'differentAccount' };
    if (result.kind === 'signedIn') {
      return after === null ? { kind: 'failed', error: NO_ANSWER } : { kind: 'signedIn' };
    }
    if (result.error.code === 'auth.cancelled') return { kind: 'cancelled' };
    return {
      kind: 'failed',
      error:
        result.error.code === 'network' ? NO_ANSWER : { code: 'unknown', params: {}, hint: null },
    };
  }
  return { request, stepUp, wipe: signOutHere };
}
