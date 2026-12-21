// The console shell (design 06 §8.1, §3.3): the product name, the environment badge (LOCAL, STAGING,
// nothing in production), the sidebar that collapses into a menu button under 1024 px, and the content
// area. Queried by role and name (09 §4.10). Rendering it writes nothing to the browser's storage (R-5).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import { act } from 'react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import type { ConsoleClient } from '../api/client';
import { ConsoleClientProvider } from '../api/client-context';
import type { AppEnv } from '../config';
import { consoleI18n } from '../i18n';
import { createRoutes } from '../router';

// The index route is the Overview, which reads through the console's client: one that never answers, since
// these tests are about the shell around the page.
const idleClient = {
  rpc: () => ({ abortSignal: () => new Promise(() => undefined) }),
} as unknown as ConsoleClient;

async function renderAt(path: string, env: AppEnv = 'local'): Promise<void> {
  const router = createMemoryRouter(createRoutes(env), { initialEntries: [path] });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={idleClient}>
          <RouterProvider router={router} />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  // The routes load lazily; under `pnpm verify`'s parallel load the first render took over the default
  // 1 s three times on Thu 12 Nov 2026 (B01b), so the wait is longer. The assertion is the same.
  await screen.findByRole('banner', {}, { timeout: 10_000 });
}

describe('the console shell (design 06 §8.1)', () => {
  afterEach(() => {
    cleanup();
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
    const link = within(nav).getByRole('link', { name: 'Staff and roles' });
    expect(link.getAttribute('href')).toBe('/staff');
    expect(link.getAttribute('aria-current')).toBeNull();
    act(() => {
      link.click();
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Staff and roles' })).toBeTruthy();
    expect(link.getAttribute('aria-current')).toBe('page');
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
    await renderAt('/wallet');
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeTruthy();
  });

  it('writes nothing to localStorage, sessionStorage or cookies (R-5)', async () => {
    await renderAt('/');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).toBe('');
  });
});
