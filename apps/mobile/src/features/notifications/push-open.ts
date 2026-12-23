// Where a tapped push leads (05 §11 Tap; B25). The push's data is `{type, id, url?}` (03 §3.20 as built): `id`
// is the inbox row's. The target comes from that row's type and ctx (notificationRoute), as for a tap in the
// inbox, so the push's own `url` is never trusted for navigation: the newest page is read once and the row
// found by its id. A row not on it, a malformed one or a failed read opens the inbox, where every row is.
// M32 (the changes sheet) is asked for through the route (openRoute); M40's sheet is left out, as in the inbox,
// until B39 presents it.
import { listNotifications, type NotificationListClient } from '@cousj/api-client';
import { isLinkId, type LinkRoute } from '../../lib/links';
import { notificationRoute, openRoute } from '../../lib/notification-route';

/** The newest page's size for the lookup: the server's maximum (list_notifications, 1 to 50). */
const PAGE = 50;

export const INBOX: LinkRoute = { pathname: '/notifications' };

/** The inbox row a push names, or null for data that names none (another sender's, or malformed). */
export function readPushId(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const id: unknown = (data as Record<string, unknown>)['id'];
  return isLinkId(id) ? id : null;
}

/** Never rejects. */
export async function pushTarget(
  client: NotificationListClient,
  id: string,
  signal: AbortSignal,
): Promise<LinkRoute> {
  try {
    const { data, error } = await listNotifications(client, { limit: PAGE }, signal);
    if (error !== null) return INBOX;
    const row = data.notifications.find((notification) => notification.id === id);
    if (row === undefined) return INBOX;
    const destination = notificationRoute(row.type, row.ctx);
    return destination.kind === 'route' ? openRoute(destination) : INBOX;
  } catch {
    return INBOX;
  }
}
