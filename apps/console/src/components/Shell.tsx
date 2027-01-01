// The console shell (design 06 §8.1, §3.3): a navy sidebar with the product name, the environment badge, the
// sections and the staff member (a navy top bar under 1024 px, Tailwind's lg, where a menu button opens the
// sections) and the content area. The sidebar holds one
// link per page that has landed, without the admin-only pages unless the caller is known to be an admin (06 §5.1; the
// server decides again), and the two queues carry a count from admin_overview(). The « MODE TEST » banner
// comes with the steps that give it its data.
import { adminOverview } from '@cousj/api-client';
import { tk } from '@cousj/i18n';
import { onlineManager, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  CalendarDays,
  CarFront,
  Car,
  ChartColumn,
  Flag,
  Fuel,
  History,
  LayoutDashboard,
  Scale,
  School,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
  ScanSearch,
} from 'lucide-react';
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink, Outlet, useLocation } from 'react-router';
import { useConsoleClient } from '../api/client-context';
import { ReadFailure, unwrap } from '../api/read-failure';
import { useStaff } from '../auth/useStaff';
import type { AppEnv, Config } from '../config';
import { SignOut } from './SignOut';

const POLL_MS = 60_000;
const REFUSED = new Set(['forbidden', 'mfa_required', 'reauth_required']);

const SECTIONS = [
  { to: '/', label: tk('console.overview.title'), icon: LayoutDashboard },
  { to: '/reports', label: tk('console.reports.title'), icon: Flag, queue: 'reports' },
  { to: '/contests', label: tk('console.contests.title'), icon: Scale, queue: 'contests' },
  { to: '/car-reviews', label: tk('console.carReviews.title'), icon: Car, flag: 'vehicles' },
  { to: '/users', label: tk('console.shell.nav.users'), icon: Users },
  { to: '/sanctions', label: tk('console.sanctions.title'), icon: Ban },
  { to: '/search-flags', label: tk('console.searchFlags.title'), icon: ScanSearch },
  { to: '/campuses', label: tk('console.campuses.title'), icon: School },
  { to: '/calendar', label: tk('console.calendar.title'), icon: CalendarDays },
  { to: '/staff', label: tk('console.staff.title'), icon: ShieldCheck, admin: true },
  { to: '/pricing', label: tk('console.pricing.sections'), icon: Fuel, admin: true },
  { to: '/wallet', label: tk('console.wallet.title'), icon: Wallet, admin: true },
  { to: '/stats', label: tk('console.stats.title'), icon: ChartColumn, flag: 'admin_stats' },
  { to: '/rules', label: tk('console.rules.title'), icon: SlidersHorizontal },
  { to: '/audit', label: tk('console.auditLog.title'), icon: History, admin: true },
  { to: '/settings', label: tk('console.settings.title'), icon: Settings, admin: true },
] as const;

function Sections() {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const staff = useStaff();
  const admin = staff?.admin === true;
  // The same read and key as the Overview page's all-campuses counts, so the two share one call.
  const overview = useQuery({
    queryKey: ['overview', null],
    queryFn: async ({ signal }) => unwrap(await adminOverview(client, null, signal)),
    // A refused caller (not staff, MFA or step-up owed) is not asked again every minute; any other
    // failure is, so a passing fault does not leave the counts gone.
    refetchInterval: (query) =>
      query.state.error instanceof ReadFailure && REFUSED.has(query.state.error.code)
        ? false
        : POLL_MS,
    refetchIntervalInBackground: false,
  });
  // A decision changes what waits: read the counts again after any write, so no page has to know about the badges.
  const queries = useQueryClient();
  useEffect(
    () =>
      queries.getMutationCache().subscribe((event) => {
        const status = event.type === 'updated' ? event.action.type : undefined;
        if (status === 'success' || status === 'error') {
          void queries.invalidateQueries({ queryKey: ['overview'] });
        }
      }),
    [queries],
  );
  // A failed re-read keeps the old answer in the cache: a count the caller may no longer see is not shown.
  const counts = overview.isError ? undefined : overview.data;
  const unknown = overview.isError;
  const waiting = {
    reports: counts?.reports.queue_total ?? 0,
    contests: counts?.contests.open ?? 0,
  };
  return (
    <ul className="grid gap-1 p-3">
      {SECTIONS.filter(
        (section) =>
          (admin || !('admin' in section)) &&
          (!('flag' in section) || staff?.flags[section.flag] === true),
      ).map((section) => {
        const count = 'queue' in section ? waiting[section.queue] : 0;
        const Icon = section.icon;
        return (
          <li key={section.to}>
            <NavLink
              to={section.to}
              end={section.to === '/'}
              className="flex min-h-12 items-center gap-3 rounded-md px-3 font-medium hover:underline scroll-my-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-card aria-[current=page]:bg-card aria-[current=page]:text-primary"
            >
              <Icon aria-hidden="true" className="size-5 shrink-0" />
              <span className="flex-1">{t(section.label)}</span>
              {'queue' in section && unknown ? (
                // A failed count is not an empty queue: say it is unknown (the old answer is not shown).
                <>
                  {' '}
                  <span
                    aria-hidden="true"
                    className="rounded-full border border-current px-2 text-sm"
                  >
                    {t('console.shell.nav.countUnknownMark')}
                  </span>
                  <span className="sr-only">{t('console.shell.nav.countUnknown')}</span>
                </>
              ) : count === 0 ? null : (
                <>
                  {' '}
                  <span
                    aria-hidden="true"
                    className="rounded-full bg-destructive px-2 text-sm font-semibold text-destructive-foreground"
                  >
                    {count}
                  </span>
                  <span className="sr-only">{t('console.shell.nav.waiting', { count })}</span>
                </>
              )}
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

// Reads pause while the browser is offline and resume on reconnect (TanStack's default, kept by api/query-client.ts), so a page would say "Loading…" with no
// word of why. One notice here covers every page and every search; it goes by itself when the connection returns.
function OfflineNotice() {
  const { t } = useTranslation();
  const online = useSyncExternalStore(
    (notify) => onlineManager.subscribe(notify),
    () => onlineManager.isOnline(),
  );
  if (online) return null;
  return (
    <p role="alert" className="border-b border-border bg-muted px-4 py-2 text-sm font-medium">
      {t('console.shell.offline')}
    </p>
  );
}

export function Shell({
  appEnv,
  idpEndSessionUrls,
  children,
}: {
  appEnv: AppEnv;
  idpEndSessionUrls: Config['idpEndSessionUrls'];
  /** What the content area shows instead of the routed page (the route error screen). */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const navId = useId();
  // Each page names itself in the window title (WCAG 2.4.2); the overview and unknown pages keep the product name.
  const { pathname } = useLocation();
  const page = SECTIONS.find(
    (section) =>
      section.to !== '/' && (pathname === section.to || pathname.startsWith(`${section.to}/`)),
  );
  const product = t('console.shell.productName');
  return (
    <div className="min-h-screen bg-page font-sans text-foreground lg:flex">
      <title>{page === undefined ? product : `${t(page.label)} · ${product}`}</title>
      <header className="flex flex-wrap items-center gap-3 bg-primary px-4 py-2 text-accent lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-1 lg:self-start lg:px-0 lg:py-0">
        <button
          type="button"
          className="min-h-12 min-w-12 rounded-md px-3 text-primary-foreground hover:underline focus-visible:outline-2 focus-visible:outline-card lg:hidden"
          aria-expanded={menuOpen}
          aria-controls={navId}
          onClick={() => {
            setMenuOpen((open) => !open);
          }}
        >
          {t('console.shell.menu')}
        </button>
        <div className="flex flex-wrap items-center gap-3 lg:px-4 lg:pt-4">
          <span className="rounded-tile bg-card p-2 text-primary">
            <CarFront aria-hidden="true" className="size-5" />
          </span>
          <span className="text-lg font-semibold text-primary-foreground">{product}</span>
        </div>
        <nav
          id={navId}
          aria-label={t('console.shell.navigation')}
          className={`${menuOpen ? 'block' : 'hidden'} w-full lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto`}
        >
          <Sections />
        </nav>
        <SignOut idpEndSessionUrls={idpEndSessionUrls} appEnv={appEnv} />
      </header>
      <div className="min-w-0 flex-1">
        <OfflineNotice />
        <main className="p-6">{children ?? <Outlet />}</main>
      </div>
    </div>
  );
}
