// The account deletion's calls (B43 part 5d; 05 M61; 09 §2.6): get_deletion_blockers(), what the member must still
// finish, and request_account_deletion(), which ends what is ahead at once, signs the member out everywhere and
// schedules the deletion (a sign-in older than the step-up window is refused with reauth_required). The answer is
// parsed with @cousj/schemas before the caller sees it; a server error comes back parsed (03 §1.3), a malformed
// answer is the `unknown` error. The caller owns the time limit and passes its abort signal.
import {
  parseDeletionBlockers,
  parseDeletionRequest,
  type DeletionBlocker,
  type DeletionRequest,
} from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client the two calls use; a SupabaseClient typed with the generated Database has it. */
export interface AccountDeletionClient {
  rpc(name: 'get_deletion_blockers' | 'request_account_deletion'): {
    abortSignal(signal: AbortSignal): Pending;
  };
}

/** What still keeps a deletion from completing at once: a trip in progress, an open dispute (M61). */
export async function getDeletionBlockers(
  client: AccountDeletionClient,
  signal: AbortSignal,
): Promise<RpcResult<DeletionBlocker[]>> {
  return settle(
    await client.rpc('get_deletion_blockers').abortSignal(signal),
    signal,
    parseDeletionBlockers,
  );
}

/** Asks for the deletion: step-up needed; idempotent (a second call answers with the first request's dates). */
export async function requestAccountDeletion(
  client: AccountDeletionClient,
  signal: AbortSignal,
): Promise<RpcResult<DeletionRequest>> {
  return settle(
    await client.rpc('request_account_deletion').abortSignal(signal),
    signal,
    parseDeletionRequest,
  );
}
