// TopBarFrame: the small top bar the flow pages draw by hand (07 §5.12; issue 1418, find-6).
import { screen } from '@testing-library/react-native';
import { Platform, View } from 'react-native';
import { renderWithI18n } from '../test/render';
import { TopBarFrame } from './TopBarFrame';

describe('TopBarFrame', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each([
    ['android', 64, 4],
    ['ios', 48, 8],
  ] as const)('on %s is %d dp high', async (os, height, gap) => {
    jest.replaceProperty(Platform, 'OS', os);
    await renderWithI18n(
      <TopBarFrame testID="bar">
        <View />
      </TopBarFrame>,
    );
    expect(screen.getByTestId('bar')).toHaveStyle({ minHeight: height, gap, paddingTop: 0 });
  });
});
