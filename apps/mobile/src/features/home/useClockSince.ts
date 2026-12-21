// Home's clock for time-gated controls (Open trip day, T−60): Home reads once on focus, so its `readAt` stands
// still while the screen stays open or the app waits in the background. This moves it on by the time that has
// passed since the read, checked every 30 s (like the trip day's useNow), so a button opens without a tap. In
// production `readAt` is the wall clock at the read, so the result is the current time; a fixed `readAt` (tests,
// a pinned `now`) keeps its own timeline.
import { useEffect, useState } from 'react';
import { NOW_TICK_MS } from '../trip/useNow';

export function useClockSince(readAt: Date): Date {
  // The elapsed time names the read it belongs to, so a new read starts again from nothing.
  const [moved, setMoved] = useState<{ read: Date; ms: number } | null>(null);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(
      () => setMoved({ read: readAt, ms: Date.now() - start }),
      NOW_TICK_MS,
    );
    return () => clearInterval(timer);
  }, [readAt]);
  return new Date(readAt.getTime() + (moved?.read === readAt ? moved.ms : 0));
}
