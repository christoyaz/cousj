// The console's TanStack Query client (design 06 §3.1, §8.4, §6.4): no persistence plugin (nothing reaches
// browser storage, R-5); queues refetch on window focus; B19 clears it on every sign-out path. `networkMode: 'always'`: offline,
// a call fails at once instead of waiting, so a decision is never sent later without a new click.
import { QueryClient } from '@tanstack/react-query';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: 1,
        refetchOnWindowFocus: true,
        refetchIntervalInBackground: false,
        networkMode: 'always',
      },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}
