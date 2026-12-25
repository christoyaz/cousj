// RibbonFrame (05 §4.7; 07 §5.9 UI-9): the ribbon is part of the layout, under the status bar, over no content.
import { fireEvent, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { renderWithI18n } from '../test/render';
import { RibbonFrame, useTopOffset } from './RibbonFrame';

function Page() {
  const { top } = useSafeAreaInsets();
  const offset = useTopOffset();
  const seen = [top, offset].join('/');
  return <Text testID="page">{seen}</Text>;
}

describe('RibbonFrame', () => {
  it('draws the ribbon above the screens and tells them what it takes', async () => {
    await renderWithI18n(
      <RibbonFrame appEnv="staging">
        <Page />
      </RibbonFrame>,
    );
    expect(screen.getByRole('text', { name: 'Staging build, fictitious data' })).toBeOnTheScreen();
    expect(screen.getByTestId('page')).toHaveTextContent('0/0');
    await fireEvent(screen.getByTestId('ribbon-head'), 'layout', {
      nativeEvent: { layout: { height: 72 } },
    });
    expect(screen.getByTestId('page')).toHaveTextContent('0/72');
  });

  it('adds nothing to a production build', async () => {
    await renderWithI18n(
      <RibbonFrame appEnv="production">
        <Page />
      </RibbonFrame>,
    );
    expect(screen.queryByTestId('ribbon-head')).toBeNull();
    expect(screen.getByTestId('page')).toHaveTextContent('0/0');
  });
});
