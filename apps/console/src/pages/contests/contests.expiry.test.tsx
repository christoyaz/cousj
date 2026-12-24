// A contest read the server refuses with reauth_required (the sign-in is older than 8 hours) must reach the route guard
// with its code, like every other read (console deep check, Thu 24 Dec 2026, a low finding on the guard): the guard
// ends the session as expired only for an error that carries `code` (ReadFailure).
import { QueryClient } from '@tanstack/react-query';
import { cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClient, refused, renderPage } from '../reports/testing';
import { ContestDetailPage } from './ContestDetailPage';
import { ContestsPage } from './ContestsPage';

afterEach(cleanup);

const failure = (queries: QueryClient) =>
  queries
    .getQueryCache()
    .getAll()
    .map((query) => query.state.error)
    .find((error) => error !== null);

describe('a contest read refused with reauth_required', () => {
  it('reaches the guard with its code from the queue', async () => {
    const { client } = fakeClient(() => refused('reauth_required', 403));
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderPage(client, [{ path: '/contests', element: <ContestsPage /> }], '/contests', queries);
    await waitFor(() => {
      expect(failure(queries)).toMatchObject({ code: 'reauth_required' });
    });
  });

  it('reaches the guard with its code from one contest', async () => {
    const { client } = fakeClient(() => refused('reauth_required', 403));
    const queries = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderPage(
      client,
      [{ path: '/contests/:id', element: <ContestDetailPage /> }],
      '/contests/00000000-0000-4000-8000-000000000001',
      queries,
    );
    await waitFor(() => {
      expect(failure(queries)).toMatchObject({ code: 'reauth_required' });
    });
  });
});
