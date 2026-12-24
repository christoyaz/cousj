// while "How CoUSJ works" is up, the tab bar behind it stays readable and pressable by TalkBack
// (a11y-annotations P9: the page behind a modal sheet is hidden; MandatorySheet leaves this to the screen).
import { cleanup, renderRouter, screen } from 'expo-router/testing-library';
import { createElement, useImperativeHandle, type ReactNode, type Ref } from 'react';
import { Platform, View } from 'react-native';
import TabsLayout from '../../../app/(app)/(tabs)/_layout';
import Home from '../../../app/(app)/(tabs)/index';
import RootLayout from '../../../app/_layout';
import { fakeBootClient, online, present } from '../../../features/boot/__tests__/boot-fakes';
import { showHowItWorksOnce } from '../../../features/home';

function MockModal({ ref, children }: { ref?: Ref<unknown>; children?: ReactNode }) {
  useImperativeHandle(ref, () => ({ present: jest.fn(), dismiss: jest.fn() }));
  return createElement(View, null, children);
}
jest.mock('@gorhom/bottom-sheet', () => ({
  ...jest.requireActual<Record<string, unknown>>('@gorhom/bottom-sheet/mock'),
  BottomSheetModal: MockModal,
}));
// Jest resolves the iOS tab file; this proof is about TalkBack, so it takes the Android one.
jest.mock('../../../ui/AppTabs.ios', () => jest.requireActual<object>('../../../ui/AppTabs.tsx'));
jest.mock(
  '../../../lib/push-native',
  () => jest.requireActual<{ pushNativeStub: object }>('../../../test/push-stub').pushNativeStub,
);
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual<object>('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('../../../lib/buildInfo', () => ({
  getBuildInfo: () => ({ version: '1.0.0', build: '7', commit: 'abc1234', environment: 'test' }),
}));
jest.mock(
  '../../../features/home/about-you-required',
  () => ({ useAboutYouRequired: () => undefined }),
  {
    virtual: true,
  },
);
let mockFake: ReturnType<typeof fakeBootClient>;
jest.mock('../../../lib/supabase', () => ({
  ...jest.requireActual<object>('../../../lib/supabase'),
  getSupabase: () => mockFake.client,
}));

afterEach(async () => {
  await cleanup();
});

it('TalkBack: the tabs are hidden from TalkBack while the sheet is up', async () => {
  jest.replaceProperty(Platform, 'OS', 'android');
  mockFake = fakeBootClient(present, online());
  showHowItWorksOnce();
  await renderRouter(
    {
      _layout: RootLayout,
      '(app)/(tabs)/_layout': TabsLayout,
      '(app)/(tabs)/index': Home,
      '(app)/(tabs)/trips': () => null,
    },
    { initialUrl: '/' },
  );
  expect(await screen.findByRole('button', { name: 'Got it' })).toBeOnTheScreen();
  // The control: the tab is on screen behind the sheet.
  const tab = screen.getByRole('tab', { name: 'Trips', includeHiddenElements: true });
  let hidden = false;
  for (let node: typeof tab | null = tab; node !== null; node = node.parent) {
    if (node.props.importantForAccessibility === 'no-hide-descendants') hidden = true;
  }
  expect(hidden).toBe(true);
});
