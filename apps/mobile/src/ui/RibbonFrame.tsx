// RibbonFrame (05 §4.7; 07 §5.9 UI-9, DR-14): the environment ribbon as part of the layout, under the status bar
// and over no content. The head takes the top inset, so the screens under it are told there is none, and how
// much the head takes: a KeyboardAvoidingView measures from its parent, and a map sheet from the window. A
// production build gets its screens unchanged.
import { createContext, useContext, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AppEnv } from '../lib/env';
import { useAppTheme } from '../theme/theme';
import { E2eUrlLog } from './E2eUrlLog';
import { EnvRibbon } from './EnvRibbon';

/** What the ribbon's head takes off the top of every screen, the status bar included; 0 without it. */
export const TopOffset = createContext(0);
export const useTopOffset = () => useContext(TopOffset);

const RIBBONED: readonly AppEnv[] = ['development', 'e2e', 'staging'];

export function RibbonFrame({ appEnv, children }: { appEnv: AppEnv; children: ReactNode }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [head, setHead] = useState(0);
  // Only the three named builds: the env parser has already refused anything else (B08b).
  if (!RIBBONED.includes(appEnv)) return children;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View
        testID="ribbon-head"
        onLayout={(event) => setHead(Math.ceil(event.nativeEvent.layout.height))}
        style={{ paddingTop: insets.top }}
      >
        <EnvRibbon appEnv={appEnv} />
        <E2eUrlLog />
      </View>
      <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
        <TopOffset.Provider value={head}>
          <View style={{ flex: 1 }}>{children}</View>
        </TopOffset.Provider>
      </SafeAreaInsetsContext.Provider>
    </View>
  );
}
