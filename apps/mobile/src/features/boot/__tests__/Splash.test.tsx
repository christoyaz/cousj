// The launch splash's logo (S0-73, S0-82: USJ's full logo in the middle, 160 wide), as the phone draws it.
import { screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ImageStyle, StyleSheet } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { Splash } from '../components/Splash';

const LOGO_FILE = join(__dirname, '../../../../assets/brand/splash-usj.png');
/** A PNG's own width and height, read from its IHDR header. */
const pngSize = (file: string): [number, number] => {
  const bytes = readFileSync(file);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

describe('Splash: the logo keeps its size', () => {
  it('draws the logo 160 wide at the picture’s own shape', async () => {
    await renderWithI18n(<Splash testID="splash" text="Signing you in…" />);
    const logo = screen.getByTestId('splash.logo', { includeHiddenElements: true });
    // React Native's Image puts the picture's own size under the style, so an aspectRatio with only a
    // width derives the width from the picture's height on the phone: both sides have to be set.
    const [pictureWidth, pictureHeight] = pngSize(LOGO_FILE);
    const drawn = StyleSheet.flatten([
      { width: pictureWidth, height: pictureHeight },
      logo.props.style as ImageStyle,
    ]);
    expect(drawn.aspectRatio).toBeUndefined();
    expect(drawn).toMatchObject({ width: 160, height: (160 * pictureHeight) / pictureWidth });
  });
});
