// The console's TanStack Query client (design 06 §3.1, §8.4, §6.4): no persistence plugin (nothing reaches
// browser storage, R-5); queues refetch on window focus; B19 clears it on every sign-out path. Mutations run with
// `networkMode: 'always'`: offline they fail at once instead of waiting, so a decision is never sent later without
// a new click. Queries keep the default: a read paused offline resumes, and lists are read again on reconnect.
import { QueryCache, QueryClient } from '@tanstack/react-query';
import { signInHeld } from '../auth/sign-in-hold';
import { isRefusal, ReadFailure } from './read-failure';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    // A refused read drops what was read before (the caller may no longer see it), and it stays dropped through a
    // later passing fault: only a read that succeeds brings data back.
    queryCache: new QueryCache({
      onError: (error, query) => {
        // The page under a dialog that asks the caller to sign in again keeps its rows: dropping them would take
        // the dialog with them. Every other refusal drops them.
        const heldSignIn =
          signInHeld() &&
          error instanceof ReadFailure &&
          (error.code === 'mfa_required' || error.code === 'reauth_required');
        if (!heldSignIn && isRefusal(error) && query.state.data !== undefined)
          query.setState({ data: undefined, dataUpdatedAt: 0 });
      },
    }),
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: true, refetchIntervalInBackground: false },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}
