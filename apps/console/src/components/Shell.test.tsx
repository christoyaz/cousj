// The console shell (design 06 §8.1, §3.3): the product name, the environment badge (LOCAL, STAGING,
// nothing in production), the sidebar that collapses into a menu button under 1024 px, and the content
// area. Queried by role and name (09 §4.10). Rendering it writes nothing to the browser's storage (R-5).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { act } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PublicConfig } from '@cousj/api-client';
import type { ConsoleClient } from '../api/client';
import { ConsoleClientProvider } from '../api/client-context';
import { AuthContext } from '../auth/AuthProvider';
import { fakeAuth } from '../auth/test-auth';
import { PublicConfigGate } from '../boot/PublicConfigGate';
import type { AppEnv } from '../config';
import { consoleI18n } from '../i18n';
import { createRoutes } from '../router';

// The shell reads admin_whoami (which links to offer) and admin_overview (the queue badges); the pages' own reads
// never answer, since these tests are about the shell around the page.
function client({
  roles = ['admin'],
  reports = 0,
  contests = 0,
  flags = {},
}: {
  roles?: string[] | null;
  reports?: number;
  contests?: number;
  flags?: Record<string, boolean>;
} = {}): ConsoleClient {
  const never = new Promise(() => undefined);
  const answers: Record<string, unknown> = {
    admin_whoami:
      roles === null
        ? undefined
        : {
            user_id: '5e6f7a8b-9c0d-4e1f-a2b3-4c5d6e7f8a9b',
            display_name: 'Lina Fares',
            roles,
            account_status: 'active',
            aal: 'aal2',
            mfa: { required: true, enrolled: true },
            environment: null,
            wallet_provider: null,
            flags,
          },
    admin_overview: {
      campus_id: null,
      reports: {
        open_unassigned: 0,
        assigned_to_me: 0,
        escalated: 0,
        queue_total: reports,
        oldest_open_at: null,
        overdue: 0,
      },
      contests: { open: contests, overdue: 0 },
      campuses: [],
    },
  };
  return {
    rpc: (name: string) => ({
      abortSignal: () =>
        answers[name] === undefined
          ? never
          : Promise.resolve({ data: answers[name], error: null, status: 200 }),
    }),
  } as unknown as ConsoleClient;
}

const CONFIG: PublicConfig = {
  provider: 'keycloak',
  minVersion: { android: '1.0.0', ios: '1.0.0' },
  maintenance: false,
  supportEmail: null,
};

async function renderAt(path: string, env: AppEnv = 'local', api = client()): Promise<QueryClient> {
  const router = createMemoryRouter(createRoutes(env), { initialEntries: [path] });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={api}>
          <AuthContext.Provider value={fakeAuth({ startedAt: new Date().toISOString() })}>
            <PublicConfigGate load={() => Promise.resolve(CONFIG)}>
              <RouterProvider router={router} />
            </PublicConfigGate>
          </AuthContext.Provider>
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  // The routes load lazily; under `pnpm verify`'s parallel load the first render took over the default
  // 1 s three times on Thu 12 Nov 2026 (B01b), so the wait is longer. The assertion is the same.
  await screen.findByRole('banner', {}, { timeout: 10_000 });
  return queries;
}

/** The counts as admin_overview answers them now; `refused` makes every later read fail. */
function changing() {
  const state = { reports: 3, refused: false, failing: false, reads: 0 };
  const api = {
    rpc: (name: string) => ({
      abortSignal: () => {
        if (name !== 'admin_overview')
          return client()
            .rpc(name as never)
            .abortSignal(noSignal);
        state.reads += 1;
        if (state.refused || state.failing) {
          const [code, message, status] = state.refused
            ? ['PT403', 'forbidden', 403]
            : ['', 'Failed to fetch', 0];
          return Promise.resolve({ data: null, error: { code, message }, status });
        }
        return client({ reports: state.reports })
          .rpc(name as never)
          .abortSignal(noSignal);
      },
    }),
  } as unknown as ConsoleClient;
  return { state, api };
}
const noSignal = new AbortController().signal;

/** What every decision page does: a mutation through the console's query client. */
const decide = (queries: QueryClient) =>
  act(() =>
    queries
      .getMutationCache()
      .build(queries, { mutationFn: () => Promise.resolve(null) })
      .execute(undefined),
  );

describe('the console shell (design 06 §8.1)', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('names the product in the top bar and in the document title (06 §3.3)', async () => {
    await renderAt('/');
    expect(within(screen.getByRole('banner')).getByText('CoUSJ Console')).toBeTruthy();
    expect(document.title).toBe('CoUSJ Console');
  });

  it.each([
    ['local', 'LOCAL'],
    ['staging', 'STAGING'],
  ] as const)('shows the %s environment badge as text', async (env, label) => {
    await renderAt('/', env);
    expect(within(screen.getByRole('banner')).getByText(label)).toBeTruthy();
  });

  it('shows no environment badge in production', async () => {
    await renderAt('/', 'production');
    const banner = screen.getByRole('banner');
    expect(within(banner).queryByText('LOCAL')).toBeNull();
    expect(within(banner).queryByText('STAGING')).toBeNull();
  });

  it('keeps the sections, then Sign out at their foot, in the bar that names the product (look B)', async () => {
    await renderAt('/');
    const bar = screen.getByRole('banner');
    const nav = within(bar).getByRole('navigation', { name: 'Console sections' });
    const out = within(bar).getByRole('button', { name: 'Sign out' });
    expect(nav.compareDocumentPosition(out) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const link of within(nav).getAllByRole('link')) {
      expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    }
  });

  it('has the navigation and the main content landmarks', async () => {
    await renderAt('/');
    expect(screen.getByRole('navigation', { name: 'Console sections' })).toBeTruthy();
    expect(screen.getByRole('main')).toBeTruthy();
  });

  it('lists Members in the sidebar, and the link opens the member search', async () => {
    await renderAt('/');
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    const link = within(nav).getByRole('link', { name: 'Members' });
    expect(link.getAttribute('href')).toBe('/users');
    act(() => {
      link.click();
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Members' })).toBeTruthy();
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('links the sidebar to the Staff page, and opening it shows the page (06 §9.6)', async () => {
    await renderAt('/');
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    const link = await within(nav).findByRole('link', { name: 'Staff and roles' });
    expect(link.getAttribute('href')).toBe('/staff');
    expect(link.getAttribute('aria-current')).toBeNull();
    act(() => {
      link.click();
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Staff and roles' })).toBeTruthy();
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it.each([
    ['Overview', '/'],
    ['Reports', '/reports'],
    ['Contests', '/contests'],
    ['Members', '/users'],
    ['Campuses', '/campuses'],
    ['Calendar', '/calendar'],
    ['Sanctions', '/sanctions'],
    ['Unusual searching', '/search-flags'],
    ['Staff and roles', '/staff'],
    ['Fuel and rates', '/pricing'],
    ['Rules', '/rules'],
    ['Audit log', '/audit'],
    ['App settings', '/settings'],
    ['Wallet', '/wallet'],
  ])('offers an admin %s in the sidebar', async (name, href) => {
    await renderAt('/wallet/ledger');
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    expect((await within(nav).findByRole('link', { name })).getAttribute('href')).toBe(href);
  });

  it('offers Stats only while its flag is on', async () => {
    await renderAt('/wallet/ledger', 'local', client({ flags: { admin_stats: true } }));
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    expect((await within(nav).findByRole('link', { name: 'Stats' })).getAttribute('href')).toBe(
      '/stats',
    );
  });

  it('does not offer Stats while its flag is off', async () => {
    await renderAt('/wallet/ledger');
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    // An admin-only link shows that whoami has answered.
    await within(nav).findByRole('link', { name: 'App settings' });
    expect(within(nav).queryByRole('link', { name: 'Stats' })).toBeNull();
  });

  it('marks only the page shown as current, not the Overview too', async () => {
    await renderAt('/reports');
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    expect(within(nav).getByRole('link', { name: 'Reports' }).getAttribute('aria-current')).toBe(
      'page',
    );
    expect(
      within(nav).getByRole('link', { name: 'Overview' }).getAttribute('aria-current'),
    ).toBeNull();
  });

  it.each([
    ['a moderator', ['moderator']],
    ['a caller who cannot be read yet', null],
  ])('does not offer %s the admin pages (06 §5.1)', async (_, roles) => {
    await renderAt('/wallet/ledger', 'local', client({ roles, reports: 1 }));
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    // The badge shows the reads have answered.
    await within(nav).findByRole('link', { name: 'Reports 1 waiting' });
    expect(within(nav).queryByRole('link', { name: 'Staff and roles' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'App settings' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Audit log' })).toBeNull();
    expect(within(nav).queryByRole('link', { name: 'Wallet' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Rules' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Sanctions' })).toBeTruthy();
  });

  it('reads the counts again once a decision has been sent', async () => {
    const { state, api } = changing();
    const queries = await renderAt('/wallet/ledger', 'local', api);
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    await within(nav).findByRole('link', { name: 'Reports 3 waiting' });
    state.reports = 2;
    await decide(queries);
    expect(await within(nav).findByRole('link', { name: 'Reports 2 waiting' })).toBeTruthy();
  });

  it('drops the counts and stops asking once the caller is refused', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { state, api } = changing();
    await renderAt('/wallet/ledger', 'local', api);
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    await within(nav).findByRole('link', { name: 'Reports 3 waiting' });
    state.refused = true;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(
      await within(nav).findByRole('link', { name: 'Reports Count unavailable' }),
    ).toBeTruthy();
    const reads = state.reads;
    expect(reads).toBe(2); // the poll asked once more
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(state.reads).toBe(reads);
  });

  it('asks again after a failure that is not a refusal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { state, api } = changing();
    await renderAt('/wallet/ledger', 'local', api);
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    await within(nav).findByRole('link', { name: 'Reports 3 waiting' });
    state.failing = true;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(
      await within(nav).findByRole('link', { name: 'Reports Count unavailable' }),
    ).toBeTruthy();
    state.failing = false;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(await within(nav).findByRole('link', { name: 'Reports 3 waiting' })).toBeTruthy();
  });

  it('has the staff member’s Sign out button in the top bar', async () => {
    await renderAt('/wallet/ledger');
    const bar = screen.getByRole('banner');
    expect(within(bar).getByRole('button', { name: 'Sign out' })).toBeTruthy();
  });

  it('shares one counts read with the Overview page', async () => {
    const { state, api } = changing();
    await renderAt('/', 'local', api);
    await screen.findByRole('heading', { name: 'Needs you' });
    expect(state.reads).toBe(1);
  });

  it('counts what waits in each queue on its link (06 §8.1)', async () => {
    await renderAt('/wallet/ledger', 'local', client({ reports: 3, contests: 2 }));
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    expect(await within(nav).findByRole('link', { name: 'Reports 3 waiting' })).toBeTruthy();
    expect(within(nav).getByRole('link', { name: 'Contests 2 waiting' })).toBeTruthy();
  });

  it('shows no count on an empty queue', async () => {
    await renderAt('/wallet/ledger', 'local', client({ reports: 0, contests: 2 }));
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    await within(nav).findByRole('link', { name: 'Contests 2 waiting' });
    expect(within(nav).getByRole('link', { name: 'Reports' })).toBeTruthy();
  });

  it('opens and closes the sidebar from the menu button, which names what it controls', async () => {
    await renderAt('/');
    const menu = screen.getByRole('button', { name: 'Menu' });
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    expect(menu.getAttribute('aria-controls')).toBe(nav.id);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    act(() => {
      menu.click();
    });
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    act(() => {
      menu.click();
    });
    expect(menu.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows "Page not found" for a route no step has built yet (06 §1.3)', async () => {
    await renderAt('/wallet/ledger');
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
  });

  it('writes nothing to localStorage, sessionStorage or cookies (R-5)', async () => {
    await renderAt('/');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });
});

describe('page titles (WCAG 2.4.2; console deep check, row 23)', () => {
  afterEach(cleanup);

  it('each page names itself in the window title, and the title follows the navigation', async () => {
    await renderAt('/campuses');
    const product = consoleI18n.t('console.shell.productName');
    expect(document.title).toBe(`${consoleI18n.t('console.campuses.title')} · ${product}`);
    const nav = screen.getByRole('navigation', { name: 'Console sections' });
    fireEvent.click(within(nav).getByRole('link', { name: /^Reports/ }));
    await waitFor(() => {
      expect(document.title).toBe(`${consoleI18n.t('console.reports.title')} · ${product}`);
    });
  });
});

describe('the sidebar counts (console deep check, row 26)', () => {
  afterEach(cleanup);

  it('says a failed count is unknown instead of showing nothing, like an empty queue', async () => {
    const { state, api } = changing();
    state.failing = true;
    await renderAt('/', 'local', api);
    const unknown = consoleI18n.t('console.shell.nav.countUnknown');
    expect(await screen.findAllByText(unknown)).toHaveLength(2); // reports and contests
    expect(
      within(
        screen.getByRole('link', { name: consoleI18n.t('console.shell.nav.users') }),
      ).queryByText(unknown),
    ).toBeNull(); // a link without a queue has nothing to count
  });
});
