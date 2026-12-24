// The console's TanStack Query client (design 06 §3.1, §8.4, §6.4): no persistence plugin (nothing reaches
// browser storage, R-5); queues refetch on window focus; B19 clears it on every sign-out path. Mutations run with
// `networkMode: 'always'`: offline they fail at once instead of waiting, so a decision is never sent later without
// a new click. Queries keep the default: a read paused offline resumes, and lists are read again on reconnect.
import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: 1, refetchOnWindowFocus: true, refetchIntervalInBackground: false },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}
