// M37's chooser is drawn over the trip day (issue 1418, day-safety-8): its route is a transparent modal, so the
// map, Back and the route stay under the scrim.
import { render } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import RootLayout from '../app/_layout';

const mockScreens: { name: string; options: unknown }[] = [];
jest.mock('expo-router', () => {
  const Stack = ({ children }: { children?: ReactNode }) => <>{children}</>;
  Stack.Screen = (props: { name: string; options: unknown }) => {
    mockScreens.push(props);
    return null;
  };
  return { Stack };
});
jest.mock('../lib/build-env', () => ({ readBuildEnv: () => ({ ok: true, appEnv: 'production' }) }));
jest.mock('../lib/export-file', () => ({ removeExportCopy: () => undefined }));
jest.mock('../features/boot', () => ({
  BootProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
  BootCover: ({ children }: { children?: ReactNode }) => <>{children}</>,
  BootRedirect: () => null,
  BuildProblemScreen: () => null,
}));
jest.mock('../theme/AppThemeProvider', () => ({
  AppThemeProvider: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
jest.mock('../features/chat', () => ({ WaitingSends: () => null }));
jest.mock('../ui', () => ({
  SheetHost: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));
jest.mock('../ui/RibbonFrame', () => ({
  RibbonFrame: ({ children }: { children?: ReactNode }) => <>{children}</>,
}));

describe('the root layout', () => {
  it('presents the Navigate chooser as a transparent modal over the trip day', async () => {
    await render(<RootLayout />);
    expect(mockScreens).toContainEqual(
      expect.objectContaining({
        name: '(app)/trip/[tripId]/navigate',
        options: { presentation: 'transparentModal', animation: 'none' },
      }),
    );
  });
});
