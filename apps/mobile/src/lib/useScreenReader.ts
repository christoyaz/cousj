import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Whether a screen reader is on, kept up to date while the app runs. */
export function useScreenReader(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let live = true;
    let heard = false; // a change heard before the first answer wins over it
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', (next) => {
      heard = true;
      setEnabled(next);
    });
    void AccessibilityInfo.isScreenReaderEnabled().then(
      (next) => {
        if (live && !heard) setEnabled(next);
      },
      () => undefined, // no answer: taken as off
    );
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return enabled;
}
