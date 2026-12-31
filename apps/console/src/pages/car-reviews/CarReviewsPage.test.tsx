// Car review (design 06 §9.13): the cars waiting, and a decision with a reason: approve, lower the category or
// reject. Queried by role and name (09 §4.10). The typed calls are tested in @cousj/api-client.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConsoleClient } from '../../api/client';
import type { Staff } from '../../auth/useStaff';
import * as staffHook from '../../auth/useStaff';
import { ConsoleClientProvider } from '../../api/client-context';
import { consoleI18n } from '../../i18n';
import { CarReviewsPage } from './CarReviewsPage';

const t = consoleI18n.t.bind(consoleI18n);
const car = {
  vehicle_id: '00000000-0000-4000-8000-000000000001',
  vehicle_model_id: 7,
  owner: { user_id: '00000000-0000-4000-8000-0000000000a1', display_name: 'Maya Khoury' },
  make: 'Category',
  model: 'Large SUV',
  variant: null,
  category: 'large_suv',
  year: 2020,
  l_per_100km: 13.1,
  kwh_per_100km: null,
  created_at: '2026-12-27T10:00:00+00:00',
};

function setup(
  decide: () => { data: unknown; error: unknown; status: number },
  shown: Partial<typeof car> = {},
) {
  const calls: Record<string, unknown>[] = [];
  const defaults = [
    { category: 'hybrid', l_per_100km: 5 },
    { category: 'small_city', l_per_100km: 7 },
    { category: 'compact', l_per_100km: 7.7 },
    { category: 'large_suv', l_per_100km: 13.1 },
    { category: 'electric', l_per_100km: null },
  ];
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({
          abortSignal: () => Promise.resolve({ data: defaults, error: null, status: 200 }),
        }),
      }),
    }),
    rpc: (name: string, args?: Record<string, unknown>) => ({
      abortSignal: () => {
        calls.push({ name, ...args });
        return Promise.resolve(
          name === 'admin_list_vehicle_reviews'
            ? { data: [{ ...car, ...shown }], error: null, status: 200 }
            : decide(),
        );
      },
    }),
  } as unknown as ConsoleClient;
  const router = createMemoryRouter([{ path: '/', element: <CarReviewsPage /> }]);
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
  return calls;
}

async function decideWith(option: string) {
  fireEvent.click(
    await screen.findByRole('button', {
      name: t('console.carReviews.decideFor', { name: 'Maya Khoury' }),
    }),
  );
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('radio', { name: option }));
  fireEvent.change(within(dialog).getByRole('textbox', { name: t('console.reason.label') }), {
    target: { value: 'Checked against the list' },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: t('console.carReviews.confirm') }));
}

const done = () => ({
  data: { vehicle_id: car.vehicle_id, review_status: 'downgraded' },
  error: null,
  status: 200,
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CarReviewsPage', () => {
  it('lists the waiting car with its owner, category and year', async () => {
    setup(done);
    expect(await screen.findByText('Maya Khoury')).toBeDefined();
    expect(screen.getByRole('cell', { name: t('vehicles.category.large_suv') })).toBeDefined();
    expect(screen.getByRole('cell', { name: '2020' })).toBeDefined();
  });

  it('lowers the category with a reason, sending what was seen', async () => {
    const calls = setup(done);
    await decideWith(
      t('console.carReviews.option.downgrade', { category: t('vehicles.category.compact') }),
    );
    await waitFor(() => {
      expect(calls.find((c) => c['name'] === 'admin_decide_vehicle_review')).toMatchObject({
        p_vehicle_id: car.vehicle_id,
        p_vehicle_model_id: 7,
        p_model_year: 2020,
        p_decision: 'downgrade',
        p_category: 'compact',
        p_reason: 'Checked against the list',
      });
    });
  });

  it('says so and reads the list again when the car changed meanwhile', async () => {
    const calls = setup(() => ({
      data: null,
      error: { message: 'version_conflict', code: 'PT409', hint: 'errors.version_conflict' },
      status: 409,
    }));
    await decideWith(t('console.carReviews.option.approve'));
    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      t('console.carReviews.changed'),
    );
    await waitFor(() => {
      expect(calls.filter((c) => c['name'] === 'admin_list_vehicle_reviews')).toHaveLength(2);
    });
  });

  it('offers only categories that burn less than the car', async () => {
    setup(done, { category: 'small_city', l_per_100km: 7 });
    fireEvent.click(await screen.findByRole('button', { name: /Maya Khoury/ }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('radio', {
      name: t('console.carReviews.option.downgrade', { category: t('vehicles.category.hybrid') }),
    });
    expect(within(dialog).getAllByRole('radio')).toHaveLength(3);
  });

  it('does not call a switched-off refusal a category that is too high', async () => {
    setup(() => ({
      data: null,
      error: { message: 'invalid_input', code: 'PT400', hint: 'errors.invalid_input' },
      status: 400,
    }));
    await decideWith(t('console.carReviews.option.approve'));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).not.toBe(t('console.carReviews.notLower'));
  });

  it('asks for nothing while cars are switched off', () => {
    vi.spyOn(staffHook, 'useStaff').mockReturnValue({ flags: {} } as unknown as Staff);
    const calls = setup(done);
    expect(screen.getByText(t('console.carReviews.off'))).toBeDefined();
    expect(calls).toHaveLength(0);
  });
});
