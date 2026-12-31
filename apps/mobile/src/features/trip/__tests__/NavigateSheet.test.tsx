// M37's rows as the board draws them (issue 1418, day-safety-6).
import { screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { renderWithI18n } from '../../../test/render';
import { expectTouchTarget } from '../../../test/touch-target';
import { NavigateSheet } from '../screens/NavigateSheet';

const shown = { includeHiddenElements: true } as const;

describe('NavigateSheet, its app rows', () => {
  beforeEach(async () => {
    await renderWithI18n(
      <NavigateSheet
        stopsLeft={2}
        googleCovers={2}
        android
        onChoose={jest.fn()}
        onClose={jest.fn()}
      />,
    );
  });

  it('gives each app its own glyph on a 40 dp tile, with the open-outside mark at the end', () => {
    for (const app of ['google', 'waze', 'other']) {
      const tile = screen.getByTestId(`tripday.navigate.${app}.tile`, shown);
      expect(StyleSheet.flatten(tile.props.style as object)).toMatchObject({
        width: 40,
        height: 40,
      });
      expect(screen.getByTestId(`tripday.navigate.${app}.out`, shown)).toBeTruthy();
    }
  });

  it('draws rows of 60 dp', () => {
    const row = screen.getByTestId('tripday.navigate.google');
    expect(StyleSheet.flatten(row.props.style as object)).toMatchObject({ minHeight: 60 });
    expectTouchTarget(row);
  });
});
