// Shared by the reports pages' tests only: a fake console client that answers each RPC from a table, and the
// providers a page needs (router, query client, i18n, the client). Never imported by a page.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { ConsoleClientProvider } from '../../api/client-context';
import type { ConsoleClient } from '../../api/client';
import { consoleI18n } from '../../i18n';

export interface Answer {
  data: unknown;
  error: unknown;
  status: number;
}

export interface Call {
  name: string;
  args: unknown;
}

export const ok = (data: unknown): Answer => ({ data, error: null, status: 200 });
export const refused = (code: string, status: number): Answer => ({
  data: null,
  error: { code: `PT${String(status)}`, message: code, details: null, hint: `errors.${code}` },
  status,
});

/** The caller's own admin_whoami answer, with the roles a test gives them (the console reads it to show or hide controls). */
export function staffWhoami(roles: string[]) {
  return {
    user_id: '00000000-0000-4000-8000-0000000000f1',
    display_name: 'Staff Tester',
    roles,
    account_status: 'active',
    aal: 'aal2',
    mfa: { required: true, enrolled: true },
    environment: null,
    wallet_provider: null,
    flags: {},
  };
}

/** Answers admin_whoami with `roles` and every other call from `answer`; a test never has to list the caller's own read. */
export function asStaff(roles: string[], answer: (call: Call) => Answer): (call: Call) => Answer {
  return (call) => (call.name === 'admin_whoami' ? ok(staffWhoami(roles)) : answer(call));
}

export function fakeClient(answer: (call: Call) => Answer) {
  const calls: Call[] = [];
  const client = {
    rpc: (name: string, args?: unknown) => ({
      abortSignal: () => {
        const call = { name, args };
        calls.push(call);
        return Promise.resolve(answer(call));
      },
    }),
  } as unknown as ConsoleClient;
  return { client, calls };
}

export function renderPage(
  client: ConsoleClient,
  routes: RouteObject[],
  path: string,
): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queries}>
      <I18nextProvider i18n={consoleI18n}>
        <ConsoleClientProvider client={client}>
          <RouterProvider router={router} />
        </ConsoleClientProvider>
      </I18nextProvider>
    </QueryClientProvider>,
  );
  return router;
}
