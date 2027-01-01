// The bottom safe-area inset for a bar or a sheet's foot, 0 while the keyboard is up: the keyboard already
// covers that strip, so keeping it left an empty band between the content and the keys (issue 1418).
import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useBottomInset(): number {
  const { bottom } = useSafeAreaInsets();
  const [open, setOpen] = useState(() => Keyboard.isVisible?.() === true);
  useEffect(() => {
    const ios = Platform.OS === 'ios'; // Android has no "will" events
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () =>
      setOpen(true),
    );
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () =>
      setOpen(false),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return open ? 0 : bottom;
}
