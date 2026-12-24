// A tapped push opens its screen (05 §11 Tap; B25). Once the boot let an active member into the shell, the tap
// that opened the app (read once) and each later tap are looked up (push-open.ts), the target is pushed over
// the shell, and the row is marked read, best effort. A delivery is opened once, however often the library
// hands it over. Nothing is read or opened before the member is in, or after the shell goes.
import type { MarkNotificationsReadClient, NotificationListClient } from '@cousj/api-client';
import { markNotificationsRead } from '@cousj/api-client';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import type { PushTap, PushTapPort } from '../../lib/push';
import { appPushTaps } from '../../lib/push-native';
import { getSupabase } from '../../lib/supabase';
import { pushTarget, readPushId } from './push-open';
import { INBOX_TIMEOUT_MS } from './queries';

export interface PushOpenOptions {
  /** The boot gate let an active member into the shell (as usePushRegistration's). */
  active: boolean;
  /** The app's tap port when left out. */
  port?: PushTapPort;
  /** The app's Supabase client when left out. */
  client?: NotificationListClient & MarkNotificationsReadClient;
}

export function usePushOpen({ active, port, client }: PushOpenOptions): void {
  const router = useRouter();
  const navigate = useRef(router);
  useEffect(() => {
    navigate.current = router;
  });
  useEffect(() => {
    // Made before the member is in, so that a tap's age counts from when the app got it (05 §12.3).
    const taps = port ?? appPushTaps();
    if (!active) return undefined;
    const rpc = client ?? getSupabase();
    const opened = new Set<string>();
    const calls = new Set<AbortController>();
    let live = true;

    const timed = async <T>(call: (signal: AbortSignal) => Promise<T>): Promise<T> => {
      const controller = new AbortController();
      calls.add(controller);
      const timer = setTimeout(() => controller.abort(), INBOX_TIMEOUT_MS);
      try {
        return await call(controller.signal);
      } finally {
        clearTimeout(timer);
        calls.delete(controller);
      }
    };

    const open = async (tap: PushTap) => {
      if (opened.has(tap.key)) return;
      opened.add(tap.key);
      const id = readPushId(tap.data);
      if (id === null) return;
      const route = await timed((signal) => pushTarget(rpc, id, signal));
      if (!live) return;
      navigate.current.push(route);
      void timed((signal) => markNotificationsRead(rpc, [id], signal)).catch(() => undefined);
    };

    const subscription = taps.onTap((tap) => {
      void open(tap);
    });
    void taps.takeLaunchTap().then((tap) => (tap === null ? undefined : open(tap)));
    return () => {
      live = false;
      subscription.remove();
      for (const controller of calls) controller.abort();
    };
  }, [active, port, client]);
}
