// Who the signed-in staff member is, as the pages need them to show or hide a control (design 06 §4.2, §9.3): their id
// and whether they hold the admin role, read once through admin_whoami and kept five minutes. It is a hint about what to
// offer, never the check: the server decides every call (08 §5, R-3), so a stale or wrong answer here can only show a
// button the server then refuses. A page that acts on it hides the admin-only control until the answer is in and when it
// cannot be read, so the failing case is a missing button, not a button that is refused.
import { adminWhoami } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useConsoleClient } from '../api/client-context';
import { isRefusal, unwrap } from '../api/read-failure';

export interface Staff {
  id: string;
  admin: boolean;
}

/** The caller: undefined while it loads, null when it cannot be read. */
export function useStaff(): Staff | null | undefined {
  const client = useConsoleClient();
  const query = useQuery({
    queryKey: ['whoami'],
    staleTime: 5 * 60_000,
    queryFn: async ({ signal }) => unwrap(await adminWhoami(client, signal)),
  });
  // A passing fault on a later read keeps the last good answer, so no control or typed draft is taken away; a
  // refusal (no longer staff, a code or a fresh sign-in owed) drops it.
  if (query.isError && (query.data === undefined || isRefusal(query.error))) return null;
  return query.data === undefined
    ? undefined
    : { id: query.data.userId, admin: query.data.roles.includes('admin') };
}
