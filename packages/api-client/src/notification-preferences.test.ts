import { describe, expect, it, vi } from 'vitest';
import {
  getNotificationPreferences,
  setNotificationPreferences,
} from './notification-preferences.ts';

const WIRE = {
  requests: true,
  trip_changes: true,
  reminders: true,
  messages: false,
  saved_rides: true,
};
const SWITCHES = {
  requests: true,
  tripChanges: true,
  reminders: true,
  messages: false,
  savedRides: true,
};

function fake(answer: { data: unknown; error: unknown; status: number }) {
  const rpc = vi.fn(() => ({ abortSignal: () => Promise.resolve(answer) }));
  return { rpc };
}

const signal = new AbortController().signal;

describe('the notification switches (B93; 05 M65)', () => {
  it('reads them', async () => {
    const client = fake({ data: WIRE, error: null, status: 200 });
    expect(await getNotificationPreferences(client, signal)).toEqual({
      data: SWITCHES,
      error: null,
    });
    expect(client.rpc).toHaveBeenCalledWith('get_notification_preferences');
  });

  it('sends null for a switch not named, so the server keeps it', async () => {
    const client = fake({ data: WIRE, error: null, status: 200 });
    await setNotificationPreferences(client, { messages: false }, signal);
    expect(client.rpc).toHaveBeenCalledWith('set_notification_preferences', {
      p_requests: null,
      p_trip_changes: null,
      p_reminders: null,
      p_messages: false,
      p_saved_rides: null,
    });
  });

  it('saves all five under the server names and reads what was saved', async () => {
    const client = fake({ data: WIRE, error: null, status: 200 });
    expect(await setNotificationPreferences(client, SWITCHES, signal)).toEqual({
      data: SWITCHES,
      error: null,
    });
    expect(client.rpc).toHaveBeenCalledWith('set_notification_preferences', {
      p_requests: true,
      p_trip_changes: true,
      p_reminders: true,
      p_messages: false,
      p_saved_rides: true,
    });
  });

  it('brings a server refusal back parsed, and a malformed answer as unknown', async () => {
    const refused = fake({
      data: null,
      error: {
        code: 'PT400',
        message: 'invalid_input',
        details: '{"field":"notification_preferences","rule":"not_available"}',
        hint: 'errors.invalid_input',
      },
      status: 400,
    });
    const answer = await getNotificationPreferences(refused, signal);
    expect(answer.error?.code).toBe('invalid_input');
    const broken = fake({ data: { requests: true }, error: null, status: 200 });
    expect((await getNotificationPreferences(broken, signal)).error?.code).toBe('unknown');
  });
});
