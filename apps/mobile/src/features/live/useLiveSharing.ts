// What a screen needs to know about the driver's sharing for one trip (04 §5.1, §6.4): whether the position is
// shared now (or being started), and why it last stopped by itself. Both come from live-start's own state, so a
// screen opened after an app restart, or again after the driver left it, reads the truth and not its own memory.
import { useCallback, useSyncExternalStore } from 'react';
import {
  liveSharingTripId,
  liveStopReason,
  subscribeLiveSharing,
  type LiveStopReason,
} from './live-start';

export function useLiveSharing(tripId: string): {
  sharing: boolean;
  stopReason: LiveStopReason | undefined;
} {
  const sharing = useSyncExternalStore(
    subscribeLiveSharing,
    useCallback(() => liveSharingTripId() === tripId, [tripId]),
  );
  const stopReason = useSyncExternalStore(
    subscribeLiveSharing,
    useCallback(() => liveStopReason(tripId), [tripId]),
  );
  return { sharing, stopReason };
}
