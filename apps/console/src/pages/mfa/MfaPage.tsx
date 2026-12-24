// The MFA page (design 06 §4.5, §9.1): a staff member who owes a second factor enrols a TOTP authenticator (the
// QR code, or the key for manual entry) or answers the one they have, and then the staff session starts. The
// server decides aal2 (admin_session_start); this page only gathers the code. The TOTP secret lives in this
// page's state alone: never stored, never logged, and dropped once the code is accepted. The QR image is drawn
// only when it is a data image (R-6: no link built from data).
import { tk } from '@cousj/i18n';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useNavigate } from 'react-router';
import { useAuth, type MfaStart } from '../../auth/AuthProvider';
import { SessionTimers } from '../../auth/SessionTimers';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Field';

type Begun = Exclude<MfaStart, { kind: 'failed' }>;
type Problem = 'rejected' | 'failed';

const CODE = /^\d{6}$/;
const PROBLEMS = {
  rejected: tk('console.mfa.rejected'),
  failed: tk('console.mfa.failed'),
} as const;

export function MfaPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { staff, endReason, beginMfa, verifyMfa, startStaffSession, endLocal } = useAuth();
  const [begun, setBegun] = useState<Begun | 'loading' | 'unavailable'>('loading');
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [busy, setBusy] = useState(false);
  // Set once a code is accepted: the staff session start clears `staff` while it asks the server again (AuthProvider),
  // and that moment is not a sign-out, so the page must neither redirect nor lose its failure message.
  const [accepted, setAccepted] = useState(false);
  const started = useRef(false);
  const codeBox = useRef<HTMLInputElement>(null);
  const signedIn = staff !== null;

  useEffect(() => {
    if (!signedIn || started.current) return;
    started.current = true;
    void beginMfa().then((start) => {
      setBegun(start.kind === 'failed' ? 'unavailable' : start);
    });
  }, [signedIn, beginMfa]);

  // A reload loses the in-memory session (06 §4.3): nobody is signed in, so start again.
  // The reason the last session ended with (a time-out on this very page, 06 §4.4) rides along, as the guard's does.
  if (!signedIn && !accepted) {
    return <Navigate to={endReason === null ? '/login' : `/login?reason=${endReason}`} replace />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (typeof begun === 'string' || busy || !CODE.test(code)) return;
    setBusy(true);
    setProblem(null);
    const verified = await verifyMfa(begun.factorId, code);
    if (verified !== 'verified') {
      setProblem(verified);
      setCode('');
      setBusy(false);
      // The button that had the focus is off now: back to the box, for the next code (06 §8.3).
      codeBox.current?.focus();
      return;
    }
    // The code is accepted: the key and the QR code leave the page, and the factor is now one to answer.
    setBegun({ kind: 'challenge', factorId: begun.factorId });
    setAccepted(true);
    const outcome = await startStaffSession();
    if (outcome === 'ready') {
      void navigate('/', { replace: true });
      return;
    }
    if (outcome === 'not_staff' || outcome === 'restricted') {
      void navigate(`/no-access?cause=${outcome}`, { replace: true });
      await endLocal();
      return;
    }
    // A good code but no session (the server asks again, or a fault): the code is asked for again.
    setProblem('failed');
    setCode('');
    setBusy(false);
    codeBox.current?.focus();
  }

  const shell = (children: React.ReactNode) => (
    <main className="grid min-h-screen place-items-center bg-background p-6 font-sans text-foreground">
      <title>{t('console.shell.productName')}</title>
      {/* A running session sent here by an mfa_required read keeps its idle and 8-hour limits; for a sign-in that has
          not started a session there is nothing to time (the component draws nothing). */}
      <SessionTimers />
      <div className="grid w-full max-w-md gap-4">{children}</div>
    </main>
  );

  if (begun === 'loading') {
    return shell(<p role="status">{t('console.mfa.loading')}</p>);
  }
  if (begun === 'unavailable') {
    return shell(
      <>
        <p role="alert" className="rounded-md border border-destructive px-4 py-3 text-sm">
          {t('console.mfa.startFailed')}
        </p>
        <Link
          to="/login"
          className="inline-flex min-h-12 items-center justify-center rounded-md px-4 text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {t('console.auth.back_to_login')}
        </Link>
      </>,
    );
  }
  const enrolling = begun.kind === 'enroll';
  return shell(
    <>
      <h1 className="text-2xl font-semibold">
        {t(enrolling ? tk('console.mfa.title.enroll') : tk('console.mfa.title.challenge'))}
      </h1>
      <p className="text-sm text-muted-foreground">
        {t(enrolling ? tk('console.mfa.intro.enroll') : tk('console.mfa.intro.challenge'))}
      </p>
      {begun.kind === 'enroll' ? (
        <>
          {begun.qrCode.startsWith('data:image/') ? (
            <img src={begun.qrCode} alt={t('console.mfa.qr')} className="mx-auto size-48" />
          ) : null}
          <p className="text-sm">{t('console.mfa.manual')}</p>
          <code className="break-all rounded-md border border-border px-3 py-2 font-mono text-sm">
            {begun.secret}
          </code>
        </>
      ) : null}
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          void submit(event);
        }}
      >
        <label htmlFor="mfa-code" className="text-sm font-medium">
          {t('console.mfa.code')}
        </label>
        <Input
          ref={codeBox}
          id="mfa-code"
          value={code}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          onChange={(event) => {
            setCode(event.target.value);
          }}
        />
        {problem === null ? null : (
          <p role="alert" className="rounded-md border border-destructive px-4 py-3 text-sm">
            {t(PROBLEMS[problem])}
          </p>
        )}
        <Button type="submit" disabled={busy || !CODE.test(code)}>
          {t('console.mfa.verify')}
        </Button>
      </form>
    </>,
  );
}
