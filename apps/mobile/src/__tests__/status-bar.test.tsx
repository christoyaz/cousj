// The status bar's clock and icons on a light-only app (07; userInterfaceStyle 'light'): dark on every screen,
// set once in the root layout for the running app and in app.config.ts for what shows before it.
import { render } from '@testing-library/react-native';
import RootLayout from '../app/_layout';

const mockStyles: unknown[] = [];
jest.mock('expo-status-bar', () => ({
  StatusBar: ({ style }: { style?: unknown }) => {
    mockStyles.push(style);
    return null;
  },
}));
// The page a bad build shows in place of every route: the layout's shortest form, with no client and no boot.
jest.mock('../lib/build-env', () => ({ readBuildEnv: () => ({ ok: false, problems: [] }) }));
jest.mock('../lib/export-file', () => ({ removeExportCopy: () => undefined }));
jest.mock('../features/boot', () => ({ BuildProblemScreen: () => null }));

describe('the status bar', () => {
  it('draws dark icons, also over the page a bad build shows', async () => {
    await render(<RootLayout />);
    expect(mockStyles.at(-1)).toBe('dark');
  });

  it('is dark in the native projects too, before the app has started', () => {
    process.env.APP_ENV = 'development';
    const { default: config } =
      jest.requireActual<typeof import('../../app.config')>('../../app.config');
    expect(config({ config: {} } as never).plugins).toContainEqual([
      'expo-status-bar',
      { style: 'dark' },
    ]);
  });
});
