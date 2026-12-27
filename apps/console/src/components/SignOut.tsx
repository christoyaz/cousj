// The sidebar's staff member and Sign out button (design 06 §4.4, §8.1): the button ends this tab's session (the server's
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

/** The Keycloak client the console signs in through (GoTrue's: design 06 §4.4, infra/keycloak/realm-usj-dev.json). */
const KEYCLOAK_CLIENT_ID = 'cousj-supabase';

/**
 * The IdP's end-session address with what it needs to send the browser back (06 §4.4): `post_logout_redirect_uri` is
 * this console's /login, so the next person at a shared PC meets the sign-in page; Keycloak also wants the client.
 * No `id_token_hint`: the console holds no IdP token (§4.3), so the IdP may ask for a confirmation first.
 */
export function endSessionUrl(
  base: string,
  provider: 'keycloak' | 'azure',
  origin: string,
): string {
  const url = new URL(base);
  url.searchParams.set('post_logout_redirect_uri', `${origin}/login`);
  if (provider === 'keycloak') url.searchParams.set('client_id', KEYCLOAK_CLIENT_ID);
  return url.toString();
}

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
      window.location.assign(endSessionUrl(url, provider, window.location.origin));
    }
  }

  return (
    <div className="ms-auto flex items-center gap-3 text-primary-foreground lg:ms-0 lg:flex-wrap lg:justify-between lg:border-t lg:border-secondary/33 lg:p-3">
      {staff?.displayName == null ? null : <span className="text-sm">{staff.displayName}</span>}
      <Button
        variant="outline"
        className="focus-visible:outline-card"
        onClick={() => {
          void signOut();
        }}
      >
        {t('common.signOut')}
      </Button>
    </div>
  );
}
