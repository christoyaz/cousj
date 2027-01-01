// WhereToCard at rest (07 WhereToCard; 05 M11, S0-84, S0-85): the Where to? field and, under a thin line, the
// Offer a ride row, each one button with its name, each at least 48 dp high.
import { tokens } from '@cousj/design-tokens';
import { fireEvent, screen } from '@testing-library/react-native';
import { ScrollView, StyleSheet, View } from 'react-native';
import { renderWithI18n } from '../test/render';
import { WhereToCard } from './WhereToCard';

describe('WhereToCard (M11 at rest)', () => {
  it('draws Where to? and Offer a ride as two named buttons, in that reading order', async () => {
    const onWhereTo = jest.fn();
    const onOffer = jest.fn();
    await renderWithI18n(<WhereToCard onWhereTo={onWhereTo} onOffer={onOffer} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.props.accessibilityLabel as unknown)).toEqual([
      'Where to?',
      'Offer a ride',
    ]);
    await fireEvent.press(screen.getByRole('button', { name: 'Where to?' }));
    expect(onWhereTo).toHaveBeenCalledTimes(1);
    expect(onOffer).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Offer a ride' }));
    expect(onOffer).toHaveBeenCalledTimes(1);
  });

  it('keeps each target at least 48 dp high, the field 56 dp', async () => {
    await renderWithI18n(<WhereToCard onWhereTo={jest.fn()} onOffer={jest.fn()} />);
    const field = StyleSheet.flatten(screen.getByTestId('home.whereTo').props.style) as {
      minHeight?: number;
    };
    const offer = StyleSheet.flatten(screen.getByTestId('home.offerRide').props.style) as {
      minHeight?: number;
    };
    expect(field.minHeight).toBe(tokens.layout.listRowOneLine);
    expect(offer.minHeight).toBeGreaterThanOrEqual(tokens.size.touchMin);
  });

  it('draws its children above the Where to? field (the attention line and the next ride, S0-86, S0-87)', async () => {
    await renderWithI18n(
      <WhereToCard onWhereTo={jest.fn()} onOffer={jest.fn()}>
        <View testID="on-top" />
      </WhereToCard>,
    );
    const ids = screen
      .getAllByTestId(/^(on-top|home\.whereTo)$/)
      .map((n) => n.props.testID as unknown);
    expect(ids).toEqual(['on-top', 'home.whereTo']);
  });

  // Review: the card opens at its foot, and a later change of height must not pull a reader back down.
  it('opens at its foot, and leaves a member who scrolled up where they are', async () => {
    const proto = ScrollView.prototype as unknown as { scrollToEnd: () => void };
    const toEnd = jest.spyOn(proto, 'scrollToEnd');
    await renderWithI18n(<WhereToCard onWhereTo={jest.fn()} onOffer={jest.fn()} maxHeight={200} />);
    const card = screen.getByTestId('home.card.scroll');
    await fireEvent(card, 'contentSizeChange', 360, 400);
    expect(toEnd).toHaveBeenCalled();
    const scrollTo = (y: number) =>
      fireEvent.scroll(card, {
        nativeEvent: {
          contentOffset: { x: 0, y },
          contentSize: { width: 360, height: 400 },
          layoutMeasurement: { width: 360, height: 200 },
        },
      });
    await scrollTo(0);
    toEnd.mockClear();
    await fireEvent(card, 'contentSizeChange', 360, 420);
    expect(toEnd).not.toHaveBeenCalled();
    await scrollTo(220);
    await fireEvent(card, 'contentSizeChange', 360, 440);
    expect(toEnd).toHaveBeenCalled();
    expect(card.props['alwaysBounceVertical']).toBe(false);
    toEnd.mockRestore();
  });
});
