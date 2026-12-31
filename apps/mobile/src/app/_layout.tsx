// The root layout (05 §3, §3.1; M01): the theme (07 §11.1), the i18n provider, the boot gate, the sheets' host
// (ADR 0013: a ConfirmSheet is drawn there, inside the theme and the i18n) and one stack, with no header (each
// screen draws its own title). At boot it reads the build's values once with the env parser (B08b): a bad or
// missing value shows M01's problem state in place of every route, never a crash and never a value.
// BootProvider makes the app's client (getSupabase()) in its own effect, so its onAuthStateChange listener is on
// before auth-js's initialize() ends (review R4-1); BootRedirect sends each boot state to its route, and
// BootCover draws M01's splash and unreachable state over the routes (#208). The tabs are (app)/(tabs) (B25);
// the link listeners come with their step.
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Platform } from 'react-native';
import { BootCover, BootProvider, BootRedirect, BuildProblemScreen } from '../features/boot';
import { readBuildEnv } from '../lib/build-env';
import { removeExportCopy } from '../lib/export-file';
import { appI18n } from '../lib/i18n';
import { useBrandFont } from '../theme/brand-font';
import { AppThemeProvider } from '../theme/AppThemeProvider';
import { SheetHost } from '../ui';
import { WaitingSends } from '../features/chat';
import { RibbonFrame } from '../ui/RibbonFrame';

export default function RootLayout() {
  useBrandFont(); // loads the headlines' font at start-up; nothing waits for it
  const [build] = useState(() => readBuildEnv(Constants.expoConfig?.extra));
  // A data export left in the cache by the last run (05 M60).
  useEffect(removeExportCopy, []);
  return (
    <AppThemeProvider>
      {/* The app is light only, so the clock and the icons are dark on every screen, also under a sheet's scrim. */}
      <StatusBar style="dark" />
      <I18nextProvider i18n={appI18n}>
        {build.ok ? (
          <RibbonFrame appEnv={build.appEnv}>
            <BootProvider>
              <BootRedirect />
              <WaitingSends />
              <BootCover>
                <SheetHost>
                  <Stack screenOptions={{ headerShown: false }}>
                    {/* M37's chooser over the trip day, which stays drawn under its scrim (issue 1418). Android
                        only: on iOS a transparent modal is presented above the root view, so the sheet, drawn in
                        SheetHost's portal, would sit under it, out of reach (as ReportRoute.tsx says). */}
                    <Stack.Screen
                      name="(app)/trip/[tripId]/navigate"
                      options={
                        Platform.OS === 'android'
                          ? { presentation: 'transparentModal', animation: 'none' }
                          : {}
                      }
                    />
                  </Stack>
                </SheetHost>
              </BootCover>
            </BootProvider>
          </RibbonFrame>
        ) : (
          <BuildProblemScreen />
        )}
      </I18nextProvider>
    </AppThemeProvider>
  );
}
