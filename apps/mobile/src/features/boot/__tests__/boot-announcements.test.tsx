// The boot's sentences are said on both phones (07 §9.2; a11y checklist M01): nothing takes the focus to
// them, so Android has a live region and iOS an announcement.
import { screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { Splash } from '../components/Splash';
import { BootUnreachableScreen } from '../screens/BootUnreachableScreen';

describe('boot announcements', () => {
  let announce: jest.SpyInstance;
  beforeEach(() => {
    announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions');
    announce.mockClear();
    jest.replaceProperty(Platform, 'OS', 'ios');
  });
  afterEach(() => jest.restoreAllMocks());

  it('the splash says its sentence on iOS', async () => {
    await renderWithI18n(<Splash text="Signing you in…" busy />);
    expect(announce.mock.calls).toEqual([['Signing you in…', { queue: true }]]);
  });

  it('the unreachable screen says its sentence at once, on both phones', async () => {
    await renderWithI18n(<BootUnreachableScreen onRetry={jest.fn()} onHelp={jest.fn()} />);
    const line = screen.getByText(/can.t reach/iu);
    expect(line).toHaveProp('accessibilityLiveRegion', 'assertive');
    expect(announce.mock.calls).toEqual([[line.props.children, { queue: false }]]);
  });
});
