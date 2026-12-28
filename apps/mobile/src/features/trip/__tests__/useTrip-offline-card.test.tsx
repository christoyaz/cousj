// B96: what a trip's page answered is handed to the offline card; a read that got no answer is not.
import { getTrip } from '@cousj/api-client';
import { renderHook, waitFor } from '@testing-library/react-native';
import { applyTripPage } from '../../offline-card';
import { useTrip } from '../useTrip';

jest.mock('@cousj/api-client', () => ({ getTrip: jest.fn() }));
jest.mock('../../../lib/supabase', () => ({ getSupabase: () => ({}) }));
jest.mock('../../offline-card', () => ({ applyTripPage: jest.fn() }));

const ID = '11111111-2222-4333-8444-555555555555';
const read = jest.mocked(getTrip);
const applied = jest.mocked(applyTripPage);

beforeEach(() => jest.clearAllMocks());

it('hands over the page it read', async () => {
  const data = { relation: 'passenger', status: 'cancelled' };
  read.mockResolvedValue({ data, error: null } as never);
  await renderHook(() => useTrip(ID));
  await waitFor(() => expect(applied).toHaveBeenCalledWith(ID, data, expect.any(Date)));
});

it('says the trip is gone when the server does not show it', async () => {
  read.mockResolvedValue({ data: null, error: { code: 'not_found', params: {} } } as never);
  await renderHook(() => useTrip(ID));
  await waitFor(() => expect(applied).toHaveBeenCalledWith(ID, 'gone', expect.any(Date)));
});

it('hands over nothing when the read got no answer', async () => {
  read.mockResolvedValue({ data: null, error: { code: 'network', params: {} } } as never);
  const { result } = await renderHook(() => useTrip(ID));
  await waitFor(() => expect(result.current.query.status).toBe('error'));
  expect(applied).not.toHaveBeenCalled();
});
