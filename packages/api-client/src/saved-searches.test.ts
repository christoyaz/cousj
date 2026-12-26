import { describe, expect, it, vi } from 'vitest';
import { deleteSavedSearch, listSavedSearches, saveSearch } from './saved-searches.ts';

const ID = 'a9100000-0000-4000-8000-000000000001';
const ROW = {
  id: ID,
  campus_id: 'a1100000-0000-4000-8000-000000000001',
  direction: 'from_campus',
  pin: { lat: 33.9, lng: 35.58 },
  point_label: 'Jal el Dib',
  weekdays: 15,
  window_start: '17:00',
  window_end: '18:30',
  created_at: '2026-12-24T02:03:40+00:00',
};
const signal = new AbortController().signal;

function client(data: unknown, error: unknown = null) {
  const rpc = vi.fn(() => ({
    abortSignal: () => Promise.resolve({ data, error, status: error === null ? 200 : 400 }),
  }));
  return { rpc };
}

describe('listSavedSearches', () => {
  it('calls list_saved_searches and parses the rows', async () => {
    const c = client([ROW]);
    const result = await listSavedSearches(c, signal);
    expect(c.rpc).toHaveBeenCalledWith('list_saved_searches');
    expect(result.data?.[0]?.pointLabel).toBe('Jal el Dib');
  });

  it('gives the refusal as an error, never rows', async () => {
    const c = client(null, {
      code: 'PT400',
      message: 'invalid_input',
      details: '{"field":"saved_search","rule":"not_available"}',
      hint: 'errors.invalid_input',
    });
    const result = await listSavedSearches(c, signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('invalid_input');
    expect(result.error?.params).toEqual({ field: 'saved_search', rule: 'not_available' });
  });

  it('keeps nothing from a malformed answer', async () => {
    const result = await listSavedSearches(client([{ ...ROW, weekdays: 0 }]), signal);
    expect(result.data).toBeNull();
    expect(result.error?.code).toBe('unknown');
  });
});

describe('saveSearch', () => {
  it('sends every value under its server name', async () => {
    const c = client(ROW);
    const result = await saveSearch(
      c,
      {
        campusId: ROW.campus_id,
        direction: 'from_campus',
        pin: { lat: 33.9, lng: 35.58 },
        pointLabel: 'Jal el Dib',
        weekdays: 15,
        windowStart: '17:00',
        windowEnd: '18:30',
      },
      signal,
    );
    expect(c.rpc).toHaveBeenCalledWith('save_search', {
      p_campus_id: ROW.campus_id,
      p_direction: 'from_campus',
      p_pin_lat: 33.9,
      p_pin_lng: 35.58,
      p_point_label: 'Jal el Dib',
      p_weekdays: 15,
      p_window_start: '17:00',
      p_window_end: '18:30',
    });
    expect(result.data?.id).toBe(ID);
  });

  it('gives a sixth ride’s refusal with the limit', async () => {
    const c = client(null, {
      code: 'PT409',
      message: 'limit_reached',
      details: '{"max":5}',
      hint: 'errors.limit_reached',
    });
    const result = await saveSearch(
      c,
      {
        campusId: ROW.campus_id,
        direction: 'from_campus',
        pin: ROW.pin,
        pointLabel: 'Jal el Dib',
        weekdays: 15,
        windowStart: '17:00',
        windowEnd: '18:30',
      },
      signal,
    );
    expect(result.data).toBeNull();
    expect(result.error).toMatchObject({ code: 'limit_reached', params: { max: 5 } });
  });
});

describe('deleteSavedSearch', () => {
  it('deletes by id and answers it', async () => {
    const c = client({ id: ID });
    const result = await deleteSavedSearch(c, ID, signal);
    expect(c.rpc).toHaveBeenCalledWith('delete_saved_search', { p_id: ID });
    expect(result.data).toEqual({ id: ID });
  });
});
