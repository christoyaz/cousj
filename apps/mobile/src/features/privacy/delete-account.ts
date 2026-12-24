// M61's flow (05 §6.13; B43): ask for the deletion; a sign-in older than the step-up window is refused with
// reauth_required, so the member signs in again (a fresh session, 08 §5.9), once, and the request is made again.
// Any other refusal stops there. Only a deletion that was scheduled wipes this phone's session (the server has
// ended every session already). Pure over its ports, so the order is tested without a phone; never throws.
import type { DeletionRequest, ReadError, RpcResult } from '@cousj/api-client';

/**
 * What the step-up sign-in came to: the member signed in again as the same account, backed out, signed in as another
 * account (05 §6.13 step 2 says to sign that session out; the page offers a Sign out button for it, and a member who leaves it any other way stays signed in as that other account, with nothing deleted), or it failed (what it said).
 */
export type StepUpResult =
  | { kind: 'signedIn' }
  | { kind: 'cancelled' }
  | { kind: 'differentAccount' }
  | { kind: 'failed'; error: ReadError };

export interface DeleteDeps {
  /** request_account_deletion(), under its time limit. */
  request(): Promise<RpcResult<DeletionRequest>>;
  /** A fresh sign-in with the provider (the account picker is not enough: it must ask for the password). */
  stepUp(): Promise<StepUpResult>;
  /** Ends this phone's session, location sharing and push token; settles whatever the network says. */
  wipe(): Promise<void>;
}

export type DeleteOutcome =
  | { kind: 'done'; dueAt: string }
  | { kind: 'cancelled' }
  | { kind: 'differentAccount' }
  | { kind: 'stepUpFailed'; error: ReadError }
  | { kind: 'refused'; error: ReadError };

const UNKNOWN: ReadError = { code: 'unknown', params: {}, hint: null };

async function ask(deps: DeleteDeps): Promise<RpcResult<DeletionRequest>> {
  try {
    return await deps.request();
  } catch {
    return { data: null, error: UNKNOWN };
  }
}

export async function deleteAccount(deps: DeleteDeps): Promise<DeleteOutcome> {
  let answer = await ask(deps);
  if (answer.error?.code === 'reauth_required') {
    let signedIn: StepUpResult;
    try {
      signedIn = await deps.stepUp();
    } catch {
      signedIn = { kind: 'failed', error: UNKNOWN };
    }
    if (signedIn.kind === 'cancelled') return { kind: 'cancelled' };
    if (signedIn.kind === 'differentAccount') return { kind: 'differentAccount' };
    if (signedIn.kind === 'failed') return { kind: 'stepUpFailed', error: signedIn.error };
    answer = await ask(deps);
    // Asked to sign in again, and signed in: a second reauth_required is not for the member to fix by trying again here.
    if (answer.error?.code === 'reauth_required') {
      return { kind: 'stepUpFailed', error: answer.error };
    }
  }
  if (answer.error !== null) return { kind: 'refused', error: answer.error };
  try {
    await deps.wipe();
  } catch {
    // The deletion is scheduled and the server ended the sessions: a failed wipe changes nothing for the member.
  }
  return { kind: 'done', dueAt: answer.data.dueAt };
}
