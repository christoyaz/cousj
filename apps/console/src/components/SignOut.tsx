// The top bar's staff member and Sign out button (design 06 §4.4, §8.1): the button ends this tab's session (the server's
// refresh token is revoked, the cache and the staff snapshot are forgotten), then the browser goes to the IdP's
// end-session URL for the provider the public config names (VITE_IDP_END_SESSION_URLS), so the IdP's own session ends
// too; with no URL configured it goes to /login. A server that never answers must not hold the member here: the
// tab leaves once STAFF_CALL_TIMEOUT_MS has passed, having already forgotten the session.
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { STAFF_CALL_TIMEOUT_MS, useAuth } from '../auth/AuthProvider';
import { usePublicConfig } from '../boot/PublicConfigGate';
import type { Config } from '../config';
import { Button } from './ui/Button';

export function SignOut({ idpEndSessionUrls }: { idpEndSessionUrls: Config['idpEndSessionUrls'] }) {
  const { t } = useTranslation();
  const { staff, endLocal } = useAuth();
  const { provider } = usePublicConfig();
  const navigate = useNavigate();
  const leaving = useRef(false);

  async function signOut() {
    if (leaving.current) return;
    leaving.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, STAFF_CALL_TIMEOUT_MS);
    });
    await Promise.race([endLocal('signed_out'), limit]);
    clearTimeout(timer);
    const url = idpEndSessionUrls[provider];
    if (url === undefined) {
      void navigate('/login?reason=signed_out', { replace: true });
    } else {
      window.location.assign(url);
    }
  }

  return (
    <div className="ms-auto flex items-center gap-3">
      {staff?.displayName == null ? null : <span className="text-sm">{staff.displayName}</span>}
      <Button
        variant="outline"
        onClick={() => {
          void signOut();
        }}
      >
        {t('common.signOut')}
      </Button>
    </div>
  );
}
