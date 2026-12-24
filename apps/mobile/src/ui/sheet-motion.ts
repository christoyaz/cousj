// How every sheet of the app moves: always through @gorhom/bottom-sheet's animated path, in 1 ms when the OS
// asks for reduced motion, so it still snaps (05 §4.9). On the library's own reduced-motion path (5.2.14, the
// latest) an animation ends inside the assignment that starts it, and the map sheet vanished when its peek grew
// (Android run 51633323061). Why it does is not proven: the phone flow map/no-map is the check.
import type { ReduceMotion } from 'react-native-reanimated';
import { useAppTheme } from '../theme/theme';

export function useSheetMotion() {
  // AppThemeProvider sets the scale to 0 while the OS asks for reduced motion.
  const reduced = useAppTheme().animation.scale === 0;
  return {
    // The enum's value, not the enum: Jest loads no Reanimated.
    overrideReduceMotion: 'never' as ReduceMotion,
    // A new object each time: the library writes into the one it is given.
    animationConfigs: reduced ? { duration: 1 } : undefined,
  };
}
