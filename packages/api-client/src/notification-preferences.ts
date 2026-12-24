// The per-type notification switches (B93; 05 M65): get_notification_preferences() and
// set_notification_preferences(), both refused (invalid_input) while features.notification_preferences is off.
// The answer is parsed with @cousj/schemas before the caller sees it; the caller owns the time limit and passes
// its abort signal.
import { parseNotificationPreferences, type NotificationPreferences } from '@cousj/schemas';
import { settle, type Pending, type RpcResult } from './first-run-reads.ts';

/** The part of a client getNotificationPreferences uses. */
export interface NotificationPreferencesClient {
  rpc(name: 'get_notification_preferences'): { abortSignal(signal: AbortSignal): Pending };
}

/** The part of a client setNotificationPreferences uses. */
export interface SaveNotificationPreferencesClient {
  rpc(
    name: 'set_notification_preferences',
    args: {
      p_requests: boolean;
      p_trip_changes: boolean;
      p_reminders: boolean;
      p_messages: boolean;
      p_saved_rides: boolean;
    },
  ): { abortSignal(signal: AbortSignal): Pending };
}

/** The caller's switches; all on while none was ever saved. */
export async function getNotificationPreferences(
  client: NotificationPreferencesClient,
  signal: AbortSignal,
): Promise<RpcResult<NotificationPreferences>> {
  return settle(
    await client.rpc('get_notification_preferences').abortSignal(signal),
    signal,
    parseNotificationPreferences,
  );
}

/** Saves all five switches and answers what was saved. */
export async function setNotificationPreferences(
  client: SaveNotificationPreferencesClient,
  switches: NotificationPreferences,
  signal: AbortSignal,
): Promise<RpcResult<NotificationPreferences>> {
  return settle(
    await client
      .rpc('set_notification_preferences', {
        p_requests: switches.requests,
        p_trip_changes: switches.tripChanges,
        p_reminders: switches.reminders,
        p_messages: switches.messages,
        p_saved_rides: switches.savedRides,
      })
      .abortSignal(signal),
    signal,
    parseNotificationPreferences,
  );
}
