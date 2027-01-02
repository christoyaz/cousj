// SheetContent: the content View of ModalSheet, ConfirmSheet and MandatorySheet, and a WORKAROUND for Android.
//
// React Native 0.86 can apply an older React tree after the newer one in which Reanimated opened the sheet
// (FabricUIManagerBinding and MountingCoordinator::push). The sheet's body then goes back to its closed place while the
// scrim stays, until the next React commit, which sends every stored animated style again (Android runs 53188859582 and
// 53253113411). So 250 ms after the library reports the sheet open, this changes one real host prop: one React commit.
//
// It repairs the opening about 250 ms later; it does not prevent the swap, and it covers the opening only. Not at once
// in onChange: the library sends that before Reanimated has stored the open position. It needs Reanimated's
// FORCE_REACT_RENDER_FOR_SETTLED_ANIMATIONS to stay false (apps/mobile/package.json). Remove it when React Native fixes
// both ways. The map screens' sheet (AppBottomSheet) uses the same timer in its grabber, after each of its heights.
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';

const PAINT_AGAIN_MS = 250;

export interface SheetContentHandle {
  /** The library's onChange, with every index: 0 or more is open, -1 closed. */
  changed: (index: number) => void;
}

export interface SheetContentProps {
  ref: Ref<SheetContentHandle>;
  testID: string;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}

/** The timer and the host prop's value: a nativeID that changes once, 250 ms after each height the library reports. */
export function usePaintAgain(ref: Ref<SheetContentHandle>): string {
  const [paint, setPaint] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, []);
  useEffect(() => stop, [stop]);

  useImperativeHandle(
    ref,
    () => ({
      changed: (index) => {
        if (Platform.OS !== 'android') return;
        stop();
        if (index < 0) return;
        timer.current = setTimeout(() => {
          timer.current = undefined;
          setPaint((count) => count + 1);
        }, PAINT_AGAIN_MS);
      },
    }),
    [stop],
  );
  // Never empty: going from none to one rebuilds the native children. It starts with a letter: Reanimated reads a
  // leading digit as the id of a layout animation.
  return `sheet-paint-${String(paint)}`;
}

export function SheetContent({ ref, testID, style, children }: SheetContentProps) {
  // Kept here, not in the wrapper, so the library's sheet is not drawn again.
  const nativeID = usePaintAgain(ref);
  return (
    <View testID={testID} nativeID={nativeID} style={style}>
      {children}
    </View>
  );
}
