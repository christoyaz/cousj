// The sign-in page (design 06 §4.2 step 1, §4.4, §9.1): one button, no password field. The IdP comes from
// get_public_config() (01 class C4), so switching the staging demo to the Entra test directory needs no
// rebuild. `?reason=` is one of four fixed codes (06 §4.4), looked up in a list and never printed as given.
import { tk } from '@cousj/i18n';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useAuth } from '../../auth/AuthProvider';
import { usePublicConfig } from '../../boot/PublicConfigGate';
import { Button } from '../../components/ui/Button';

const REASONS = {
  idle: tk('console.login.reason.idle'),
  expired: tk('console.login.reason.expired'),
  signed_out: tk('console.login.reason.signed_out'),
  denied: tk('console.login.reason.denied'),
} as const;

function reasonKey(code: string | null): (typeof REASONS)[keyof typeof REASONS] | null {
  return code !== null && Object.hasOwn(REASONS, code)
    ? REASONS[code as keyof typeof REASONS]
    : null;
}

export function LoginPage() {
  const { t } = useTranslation();
  const { signIn } = useAuth();
  const { provider } = usePublicConfig();
  const [params] = useSearchParams();
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  const reason = reasonKey(params.get('reason'));

  async function start() {
    if (starting) return;
    setStarting(true);
    setFailed(false);
    // On success the browser is already leaving for the IdP: the button stays busy.
    if (!(await signIn(provider))) {
      setFailed(true);
      setStarting(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 font-sans text-foreground">
      <title>{t('console.shell.productName')}</title>
      <div className="grid w-full max-w-md gap-4 text-center">
        <h1 className="text-2xl font-semibold">{t('console.login.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('console.login.body')}</p>
        {reason !== null && !starting ? <p role="status">{t(reason)}</p> : null}
        {starting ? <p role="status">{t('console.login.starting')}</p> : null}
        {failed ? (
          <p role="alert" className="rounded-md border border-destructive px-4 py-3 text-sm">
            {t('console.login.failed')}
          </p>
        ) : null}
        <Button
          disabled={starting}
          onClick={() => {
            void start();
          }}
        >
          {t('console.login.button')}
        </Button>
      </div>
    </main>
  );
}
