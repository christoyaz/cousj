// The sidebar's staff member and Sign out button (design 06 §4.4, §8.1): the button ends this tab's session (the server's
// refresh token is revoked, the cache and the staff snapshot are forgotten), then the browser goes to the IdP's
// end-session URL for the provider the public config names (VITE_IDP_END_SESSION_URLS), so the IdP's own session ends
// too; with no URL configured it goes to /login. A server that never answers must not hold the member here: the
// tab leaves once STAFF_CALL_TIMEOUT_MS has passed, having already forgotten the session.
import { LogOut } from 'lucide-react';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { STAFF_CALL_TIMEOUT_MS, useAuth } from '../auth/AuthProvider';
import { usePublicConfig } from '../boot/PublicConfigGate';
import type { AppEnv, Config } from '../config';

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

/** "Lina Fares" is "LF": the first letter of the first and the last word. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  return `${words[0]?.charAt(0) ?? ''}${last?.charAt(0) ?? ''}`.toUpperCase();
}

export function SignOut({
  idpEndSessionUrls,
  appEnv,
}: {
  idpEndSessionUrls: Config['idpEndSessionUrls'];
  appEnv: AppEnv;
}) {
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

  const name = staff?.displayName ?? null;
  // The strongest role the member holds; nothing until it is known.
  const role = staff === null ? null : staff.roles.includes('admin') ? 'admin' : 'moderator';
  const env =
    appEnv === 'production'
      ? null
      : appEnv === 'staging'
        ? t('console.shell.env.staging')
        : t('console.shell.env.local');

  return (
    <div className="ms-auto flex items-center gap-3 text-primary-foreground lg:ms-0 lg:border-t lg:border-secondary/33 lg:p-3">
      {name === null ? null : (
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground"
        >
          {initials(name)}
        </span>
      )}
      <span className="min-w-0 flex-1">
        {name === null ? null : <span className="block text-sm font-semibold">{name}</span>}
        <span className="block text-sm text-accent">
          {role === null ? null : <span>{t(`console.staff.role.${role}`)}</span>}
          {env === null ? null : (
            // The dot is decoration between the two words, so it is drawn by the style sheet.
            <span className={role === null ? undefined : "before:mx-1 before:content-['·']"}>
              {env}
            </span>
          )}
        </span>
      </span>
      <button
        type="button"
        aria-label={t('common.signOut')}
        className="flex min-h-12 min-w-12 shrink-0 items-center justify-center rounded-md hover:bg-primary-foreground/10 focus-visible:outline-2 focus-visible:outline-card"
        onClick={() => {
          void signOut();
        }}
      >
        <LogOut aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
