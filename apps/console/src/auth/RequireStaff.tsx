// The console's route guard (design 06 §4.2, §4.4): what the shell shows is for a staff session that has started on the
// server (`startedAt`). A member with no session goes to /login, carrying the reason the last one ended (held by the
// AuthProvider, so it survives whichever redirect wins when the timers end a session); one who still owes the second
// factor goes to /mfa. While a session is running the guard mounts the one set of session timers, and ends the session
// as expired when the server refuses a read with reauth_required (require_staff: the SSO sign-in is older than 8 hours).
// A write refused with the same code is the step-up refusal (a ban or a setting without a sign-in under ten minutes
// old, 08 §5.9): that page keeps its dialog and says so, so writes are not watched. A read refused with mfa_required
// (the second factor is owed again) sends the member to /mfa.
// While a dialog shows one of these refusals, neither redirect happens (sign-in-hold.ts).
// The guard is only the page's door: the server decides every call (08 §5).
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAuth } from './AuthProvider';
import { signInHeld } from './sign-in-hold';
import { SessionTimers } from './SessionTimers';

/** True for an error that carries the given server code (a ReadFailure). */
function hasCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

export function RequireStaff({ children }: { children: ReactNode }) {
  const { staff, startedAt, endReason, endLocal } = useAuth();
  const queries = useQueryClient();
  const navigate = useNavigate();
  const running = startedAt !== null;

  useEffect(() => {
    if (!running) return;
    const check = (error: unknown) => {
      // A dialog is saying how to go on: it keeps the screen (sign-in-hold.ts).
      if (signInHeld()) return;
      if (hasCode(error, 'reauth_required')) void endLocal('expired');
      // The sign-in lost its second factor since the session started: the member answers a code on /mfa (06 §4.2
      // step 6), which starts the session again; the session itself is kept.
      else if (hasCode(error, 'mfa_required')) void navigate('/mfa', { replace: true });
    };
    const stopQueries = queries.getQueryCache().subscribe((event) => {
      if (event.type === 'updated' && event.action.type === 'error') check(event.action.error);
    });
    return stopQueries;
  }, [running, queries, endLocal, navigate]);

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
