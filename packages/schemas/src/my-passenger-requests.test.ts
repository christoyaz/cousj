// B32's passenger pin, the owner's side: create_passenger_request, list_my_passenger_requests and
// cancel_passenger_request, as 20261217016000_b32_create_pin.sql and 20261217017000_b32_pin_reads.sql answer.
// Fictitious data only.
import { describe, expect, it } from 'vitest';
import {
  parseMyPassengerRequests,
  parsePassengerRequestCancelled,
  parsePassengerRequestCreated,
} from './my-passenger-requests.ts';

const PIN = '9f8e7d6c-5b4a-4f3e-8d2c-1b0a9f8e7d6c';
const PIN_2 = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';
const CAMPUS = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';

/** One card as private.passenger_request_json builds it, with the pin's own point the owner also gets. */
const card = (over: Record<string, unknown> = {}) => ({
  id: PIN,
  status: 'open',
  direction: 'to_campus',
  time_kind: 'arrive_by',
  campus: { id: CAMPUS, code: 'CST', short_name: 'CST Mar Roukoz' },
  pin: { lat: 33.9, lng: 35.5 },
  pin_label: 'Jal el Dib',
  local_date: '2026-12-28',
  local_time: '07:55',
  needed_at: '2026-12-28T05:55:00+00:00',
  note: 'I wait by the pharmacy.',
  expires_at: '2026-12-28T05:45:00+00:00',
  created_at: '2026-12-23T09:00:00.123456+00:00',
  ...over,
});

describe('parseMyPassengerRequests', () => {
  it('reads a card into the keys the Sent card uses and drops the pin point', () => {
    const [mine] = parseMyPassengerRequests([card()]) ?? [];
    expect(mine).toEqual({
      id: PIN,
      direction: 'to_campus',
      timeKind: 'arrive_by',
      campus: { id: CAMPUS, code: 'CST', shortName: 'CST Mar Roukoz' },
      pinLabel: 'Jal el Dib',
      localDate: '2026-12-28',
      localTime: '07:55',
      neededAt: '2026-12-28T05:55:00+00:00',
      note: 'I wait by the pharmacy.',
      expiresAt: '2026-12-28T05:45:00+00:00',
      createdAt: '2026-12-23T09:00:00.123456+00:00',
    });
    expect(JSON.stringify(mine)).not.toContain('33.9');
  });

  it('reads an empty list, and a card with no note', () => {
    expect(parseMyPassengerRequests([])).toEqual([]);
    expect(parseMyPassengerRequests([card({ note: null })])).toEqual([
      expect.objectContaining({ note: null }),
    ]);
  });

  it('drops an unknown key such as an e-mail or a role', () => {
    const [mine] =
      parseMyPassengerRequests([card({ email: 'maya@usj.test', role: 'student' })]) ?? [];
    expect(Object.keys(mine ?? {})).not.toContain('email');
    expect(Object.keys(mine ?? {})).not.toContain('role');
  });

  it('refuses the whole answer when one card breaks a rule', () => {
    for (const bad of [
      card({ status: 'cancelled' }),
      card({ id: 'not-a-uuid' }),
      card({ direction: 'sideways' }),
      card({ time_kind: 'whenever' }),
      card({ campus: { id: CAMPUS, code: '', short_name: 'x' } }),
      card({ local_date: '28/12/2026' }),
      card({ local_time: '25:00' }),
      card({ pin_label: null }),
      card({ needed_at: 'soon' }),
      card({ created_at: 'yesterday' }),
      card({ campus: { id: 'CST', code: 'CST', short_name: 'CST Mar Roukoz' } }),
      card({ direction: 'to_campus', time_kind: 'depart_at' }),
      card({ direction: 'from_campus', time_kind: 'arrive_by' }),
      card({ pin_label: '' }),
      card({ expires_at: 'tomorrow' }),
    ]) {
      expect(parseMyPassengerRequests([card({ id: PIN_2 }), bad])).toBeNull();
    }
  });

  it('refuses a list that is not an array or repeats a pin', () => {
    expect(parseMyPassengerRequests(null)).toBeNull();
    expect(parseMyPassengerRequests({ rows: [] })).toBeNull();
    expect(parseMyPassengerRequests([card(), card()])).toBeNull();
    expect(parseMyPassengerRequests([card(), card({ id: PIN.toUpperCase() })])).toBeNull();
    // The staff setting has no maximum, so a long list is still a good answer.
    const many = Array.from({ length: 25 }, (_, i) =>
      card({ id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` }),
    );
    expect(parseMyPassengerRequests(many)).toHaveLength(25);
  });
});

describe('parsePassengerRequestCreated', () => {
  it('reads the id and the expiry', () => {
    expect(
      parsePassengerRequestCreated({
        passenger_request_id: PIN,
        expires_at: '2026-12-28T05:55:00+00:00',
      }),
    ).toEqual({ id: PIN, expiresAt: '2026-12-28T05:55:00+00:00' });
  });

  it('refuses a missing id, a bad expiry and a non-object', () => {
    expect(parsePassengerRequestCreated({ expires_at: '2026-12-28T05:55:00+00:00' })).toBeNull();
    expect(
      parsePassengerRequestCreated({ passenger_request_id: PIN, expires_at: 'soon' }),
    ).toBeNull();
    expect(parsePassengerRequestCreated(null)).toBeNull();
  });
});

describe('parsePassengerRequestCancelled', () => {
  it('reads the id of the removed pin', () => {
    expect(
      parsePassengerRequestCancelled({ passenger_request_id: PIN, status: 'cancelled' }),
    ).toEqual({
      id: PIN,
    });
  });

  it('refuses any other status and a bad id', () => {
    expect(
      parsePassengerRequestCancelled({ passenger_request_id: PIN, status: 'open' }),
    ).toBeNull();
    expect(
      parsePassengerRequestCancelled({ passenger_request_id: 'x', status: 'cancelled' }),
    ).toBeNull();
    expect(parsePassengerRequestCancelled([])).toBeNull();
  });
});
