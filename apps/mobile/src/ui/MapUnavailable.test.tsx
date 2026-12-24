// MapUnavailable (05 §4.1, M11 S0-88): a plain background, the off-map icon and the one line, "Map unavailable".
import { screen } from '@testing-library/react-native';
import { AccessibilityInfo, Platform } from 'react-native';
import { renderWithI18n } from '../test/render';
import { MapUnavailable } from './MapUnavailable';

describe('MapUnavailable', () => {
  afterEach(() => jest.restoreAllMocks());

  it('says "Map unavailable" over an opaque background, and has no action', async () => {
    await renderWithI18n(<MapUnavailable bottomInset={240} />);
    expect(screen.getByText('Map unavailable')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
    const style = screen.getByTestId('map-unavailable').props.style as Record<string, unknown>;
    expect(style).toMatchObject({ paddingBottom: 240 });
    expect(style.backgroundColor).toEqual(expect.any(String));
  });

  it('is announced on iOS, since it appears without a tap (05 §14 4.1.3)', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const said = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => undefined);
    await renderWithI18n(<MapUnavailable />);
    expect(said).toHaveBeenCalledWith('Map unavailable', { queue: true });
  });

  it('is a polite live region for TalkBack', async () => {
    await renderWithI18n(<MapUnavailable />);
    expect(screen.getByTestId('map-unavailable-live').props.accessibilityLiveRegion).toBe('polite');
  });
});
