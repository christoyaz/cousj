// The shell's listener on the member's own user: topic (B25; 05 §8; 02 §6.10, §7.2): once the boot gate let an active
// member in, it joins user:<uid> and raises the notification signal (lib/notification-signal) on each
// notification.created and on each join, the first one and after each loss: an event sent while the topic was not
// joined is never replayed, and one sent before Realtime streams can be lost, so the join reads the inbox again
// (the student's decision, 16 Nov 2026, issue #100). The bell and an open inbox do the reading. The channel is
// shared with the driver's live.restart listener (@cousj/api-client user-topic.ts). No row, name or text rides on the
// event, and none is kept here. An account.changed is handed to the shell, which runs the boot gate again; so is
// each rejoin after a loss.
// Nothing joins for a signed-out phone, and a phone without a socket joins nothing.
import { subscribeNotifications } from '@cousj/api-client';
import { useEffect } from 'react';
import { signalNotification } from '../../lib/notification-signal';
import { getSupabase } from '../../lib/supabase';

export function useNotificationTopic({
  active,
  onAccountChanged,
}: {
  active: boolean;
  onAccountChanged?: () => void;
}): void {
  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    let topic: { unsubscribe(): void } | null = null;
    let joined = false;
    void getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        const userId = data.session?.user.id;
        if (!live || userId === undefined) return;
        topic = subscribeNotifications(getSupabase(), userId, {
          onCreated: signalNotification,
          onJoined: () => {
            signalNotification();
            // An account.changed sent while the topic was lost is never replayed: a rejoin asks again.
            if (joined) onAccountChanged?.();
            joined = true;
          },
          onAccountChanged,
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
      topic?.unsubscribe();
    };
  }, [active, onAccountChanged]);
}
