// MapUnavailable (05 §4.1, M11 S0-88): a plain background, the off-map icon and the one line, "Map unavailable".
import { screen } from '@testing-library/react-native';
import { renderWithI18n } from '../test/render';
import { MapUnavailable } from './MapUnavailable';

describe('MapUnavailable', () => {
  it('says "Map unavailable" over an opaque background, and has no action', async () => {
    await renderWithI18n(<MapUnavailable bottomInset={240} />);
    expect(screen.getByText('Map unavailable')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).toBeNull();
    const style = screen.getByTestId('map-unavailable').props.style as Record<string, unknown>;
    expect(style).toMatchObject({ paddingBottom: 240 });
    expect(style.backgroundColor).toEqual(expect.any(String));
  });
});
