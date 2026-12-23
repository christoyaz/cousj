// The callback page (design 06 §4.2 steps 3 to 5, §4.3, §4.6, §9.1; R-5): the IdP sends the browser here with
// `?code=` (or `?error=`). The code is read once and taken out of the address bar at once; the exchange runs
// once (React StrictMode runs an effect twice, and the code can be used only once); the PKCE verifiers are
// cleared whatever the outcome (AuthProvider.completeSignIn). Neither the IdP's words nor the code are shown
// or logged. Then whoami routes the member (AuthProvider.startStaffSession): the Overview, /no-access, /mfa.
import { tk } from '@cousj/i18n';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useAuth, type StaffOutcome } from '../../auth/AuthProvider';

const CALLBACK_FAILED = tk('console.auth.callback_failed');
const VERIFIER_MISSING = tk('console.auth.verifier_missing');

type State = 'working' | 'failed' | 'verifier_missing';

const ROUTES: Record<Exclude<StaffOutcome, 'failed'>, string> = {
  ready: '/',
  not_staff: '/no-access?cause=not_staff',
  restricted: '/no-access?cause=restricted',
  mfa_required: '/mfa',
};

export function AuthCallbackPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { completeSignIn, startStaffSession, endLocal } = useAuth();
  const [state, setState] = useState<State>('working');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get('error') === null ? params.get('code') : null;
    // The code, the state and any error text leave the address bar before anything else happens.
    window.history.replaceState(window.history.state, '', window.location.pathname);
    void (async () => {
      const exchange = await completeSignIn(code === '' ? null : code);
      if (exchange !== 'signed_in') {
        setState(exchange === 'verifier_missing' ? 'verifier_missing' : 'failed');
        return;
      }
      const outcome = await startStaffSession();
      if (outcome === 'failed') {
        // The message first: a sign-out that never answers must not leave the page on "Signing you in".
        setState('failed');
        await endLocal();
        return;
      }
      void navigate(ROUTES[outcome], { replace: true });
      // A member without staff access keeps no session in this tab (06 §4.2 step 5).
      if (outcome === 'not_staff' || outcome === 'restricted') await endLocal();
    })();
  }, [completeSignIn, startStaffSession, endLocal, navigate]);

  if (state === 'working') {
    return (
      <main className="grid min-h-screen place-items-center bg-background p-6 font-sans text-foreground">
        <title>{t('console.shell.productName')}</title>
        <p role="status">{t('console.auth.callback.working')}</p>
      </main>
    );
  }
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 font-sans text-foreground">
      <title>{t('console.shell.productName')}</title>
      <div className="grid max-w-md gap-4 text-center">
        <p role="alert" className="rounded-md border border-destructive px-4 py-3 text-sm">
          {t(state === 'failed' ? CALLBACK_FAILED : VERIFIER_MISSING)}
        </p>
        <Link
          to="/login"
          className="inline-flex min-h-12 items-center justify-center rounded-md px-4 text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-ring"
        >
          {t('console.auth.back_to_login')}
        </Link>
      </div>
    </main>
  );
}
