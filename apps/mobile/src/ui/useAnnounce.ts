// Says words that nothing moved the screen reader to (07 §9.2; WCAG 4.1.3). Android has live regions, which
// the caller sets on the view; iOS has none, so the words are announced when they appear or change.
import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useAnnounce(text: string | null, { interrupt = false, after = 0 } = {}) {
  useEffect(() => {
    if (text === null || text === '' || Platform.OS !== 'ios') return undefined;
    const say = () =>
      AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: !interrupt });
    if (after === 0) {
      say();
      return undefined;
    }
    // Words that change with each key: only those still there after the pause are said.
    const wait = setTimeout(say, after);
    return () => clearTimeout(wait);
  }, [text, interrupt, after]);
}
