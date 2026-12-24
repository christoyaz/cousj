// Announces the trip day's status line on iOS, which has no live region (05 M36 A11y). What counts is what was
// last said: a gap in the positions, or another screen on top, does not make the same line news again, and a late
// time that moved while nothing could be said is said on the way back.
import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useSayLine(words: string | null, lateMs: number | null, step: number) {
  const said = useRef<{ words: string; lateMs: number | null } | null>(null);
  useEffect(() => {
    if (words === null) return;
    const last = said.current;
    if (last !== null) {
      // a late time is news once it has moved by `step`; any other line once its words change
      const same =
        lateMs === null
          ? last.words === words
          : last.lateMs !== null && Math.abs(lateMs - last.lateMs) < step;
      if (same) return;
    }
    said.current = { words, lateMs };
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(words, { queue: true });
    }
  }, [words, lateMs, step]);
}
