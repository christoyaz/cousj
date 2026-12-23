// The no-access page (design 06 §4.2 step 5, §4.6, §9.1): staff access refused for one of two causes. The address
// only picks between the two fixed sentences (anything else reads as "not staff"); nothing from it is printed.
import { tk } from '@cousj/i18n';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { STAFF_CALL_TIMEOUT_MS, useAuth } from '../../auth/AuthProvider';
import { Button } from '../../components/ui/Button';

const NOT_STAFF = tk('console.noAccess.not_staff');
const RESTRICTED = tk('console.noAccess.restricted');

export function NoAccessPage() {
  const { t } = useTranslation();
  const { endLocal } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const sentence = params.get('cause') === 'restricted' ? RESTRICTED : NOT_STAFF;

  // The tab forgets the session when the server answers; a server that never does must not hold the member here.
  async function signOut() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, STAFF_CALL_TIMEOUT_MS);
    });
    await Promise.race([endLocal(), limit]);
    clearTimeout(timer);
    void navigate('/login?reason=denied', { replace: true });
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background p-6 font-sans text-foreground">
      <title>{t('console.shell.productName')}</title>
      <div className="grid max-w-md gap-4 text-center">
        <h1 className="text-2xl font-semibold">{t('console.noAccess.title')}</h1>
        <p className="text-sm text-muted-foreground">{t(sentence)}</p>
        <Button
          onClick={() => {
            void signOut();
          }}
        >
          {t('common.signOut')}
        </Button>
      </div>
    </main>
  );
}
