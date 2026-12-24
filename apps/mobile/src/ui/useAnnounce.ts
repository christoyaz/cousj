// Says words that nothing moved the screen reader to (07 §9.2; WCAG 4.1.3). Android has live regions, which
// the caller sets on the view; iOS has none, so the words are announced when they appear or change.
import { useEffect } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

export function useAnnounce(text: string | null, { interrupt = false } = {}) {
  useEffect(() => {
    if (text !== null && text !== '' && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(text, { queue: !interrupt });
    }
  }, [text, interrupt]);
}
