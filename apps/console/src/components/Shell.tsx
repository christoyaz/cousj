// The console shell (design 06 §8.1, §3.3): the top bar with the product name and the environment badge,
// the sidebar (a menu button opens it under 1024 px, Tailwind's lg) and the content area. The sidebar holds one
// link per page that has landed (Members, Staff and roles so far); the « MODE TEST » banner, the staff member's name and Sign out come
// with the steps that give them their data (whoami, get_public_config; B19 and later).
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet } from 'react-router';
import type { AppEnv } from '../config';
import { EnvBadge } from './EnvBadge';

export function Shell({ appEnv }: { appEnv: AppEnv }) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const navId = useId();
  return (
    <div className="min-h-screen bg-background font-sans text-foreground">
      <title>{t('console.shell.productName')}</title>
      <header className="flex items-center gap-3 border-b border-border px-4 py-2">
        <button
          type="button"
          className="min-h-12 min-w-12 rounded-md px-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring lg:hidden"
          aria-expanded={menuOpen}
          aria-controls={navId}
          onClick={() => {
            setMenuOpen((open) => !open);
          }}
        >
          {t('console.shell.menu')}
        </button>
        <span className="text-lg font-semibold">{t('console.shell.productName')}</span>
        <EnvBadge appEnv={appEnv} />
      </header>
      <div className="lg:flex">
        <nav
          id={navId}
          aria-label={t('console.shell.navigation')}
          className={`${menuOpen ? 'block' : 'hidden'} border-e border-border lg:block lg:min-h-screen lg:w-64`}
        >
          <ul className="grid gap-1 p-2">
            <li>
              <NavLink
                to="/users"
                className="flex min-h-12 items-center rounded-md px-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
              >
                {t('console.shell.nav.users')}
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/staff"
                className="flex min-h-12 items-center rounded-md px-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
              >
                {t('console.staff.title')}
              </NavLink>
            </li>
            <li>
              <NavLink
                to="/audit"
                className="flex min-h-12 items-center rounded-md px-3 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-muted aria-[current=page]:font-semibold"
              >
                {t('console.auditLog.title')}
              </NavLink>
            </li>
          </ul>
        </nav>
        <main className="min-w-0 flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
