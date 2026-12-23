// The console's route guard (design 06 §4.2, §4.4): what the shell shows is for a staff session that has started on the
// server (`startedAt`). A member with no session goes to /login, carrying the reason the last one ended (held by the
// AuthProvider, so it survives whichever redirect wins when the timers end a session); one who still owes the second
// factor goes to /mfa. While a session is running the guard mounts the one set of session timers, and ends the session
// as expired when the server refuses any read or write with reauth_required (the sign-in is older than 8 hours).
// The guard is only the page's door: the server decides every call (08 §5).
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import { useAuth } from './AuthProvider';
import { SessionTimers } from './SessionTimers';

/** True for an error that carries the server's `reauth_required` code (a ReadFailure or any typed failure). */
function isReauth(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'reauth_required'
  );
}

export function RequireStaff({ children }: { children: ReactNode }) {
  const { staff, startedAt, endReason, endLocal } = useAuth();
  const queries = useQueryClient();
  const running = startedAt !== null;

  useEffect(() => {
    if (!running) return;
    const check = (error: unknown) => {
      if (isReauth(error)) void endLocal('expired');
    };
    const stopQueries = queries.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') check(event.action.error);
    });
    const stopMutations = queries.getMutationCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') check(event.action.error);
    });
    return () => {
      stopQueries();
      stopMutations();
    };
  }, [running, queries, endLocal]);

  if (running) {
    return (
      <>
        <SessionTimers />
        {children}
      </>
    );
  }
  if (staff !== null) return <Navigate to="/mfa" replace />;
  return <Navigate to={endReason === null ? '/login' : `/login?reason=${endReason}`} replace />;
}
