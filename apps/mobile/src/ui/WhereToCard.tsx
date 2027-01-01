// WhereToCard at rest (07 `WhereToCard`; 05 M11, S0-84 and S0-85): Home's card, attached above the tab bar as
// one white slab with rounded top corners and the up shadow (F1), 16 dp padding. It holds the 56 dp Where to?
// field (a pill in the tonal elevation.level3, the magnifier, the label in the name style) and, under a thin
// outlineVariant line, the Offer a ride row (a primaryContainer circle with the car, the navy label, a chevron).
// The next ride and what needs attention sit on top of it later (S0-86, S0-87: they read get_home). It takes
// handlers only and calls no server.
import { tokens } from '@cousj/design-tokens';
import { useRef, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { RIPPLE, hiddenFromAccessibility } from './state';
import { UP_SHADOW } from './up-shadow';

export interface WhereToCardProps {
  /** Opens M22, "Where to?". */
  onWhereTo: () => void;
  /** Opens the publish flow (M16), which sends a member who has not attested to M08 first. */
  onOffer: () => void;
  /** What sits on top of the field: the attention line, then the next ride (S0-87, S0-86). */
  children?: ReactNode;
  /** What the screen leaves the card; a taller card scrolls, opening at its foot with Where to? in view. */
  maxHeight?: number;
  testID?: string;
}

export function WhereToCard({
  onWhereTo,
  onOffer,
  children,
  maxHeight,
  testID = 'home.card',
}: WhereToCardProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ripple = withAlpha(theme.colors.onSurface, RIPPLE);
  const whereTo = t('home.whereTo.title');
  const offer = t('home.offerRide');
  const scroll = useRef<ScrollView>(null);
  // Until the member scrolls up: a later change of height (a new line on the next ride) leaves them where they are.
  const atFoot = useRef(true);
  const toFoot = () => {
    if (atFoot.current) scroll.current?.scrollToEnd({ animated: false });
  };
  return (
    <View
      testID={testID}
      style={{
        backgroundColor: theme.colors.surface,
        borderTopStartRadius: theme.radius.xl,
        borderTopEndRadius: theme.radius.xl,
        boxShadow: UP_SHADOW,
        ...(maxHeight === undefined ? {} : { maxHeight }),
      }}
    >
      <ScrollView
        ref={scroll}
        testID={`${testID}.scroll`}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ padding: tokens.layout.cardPadding, gap: theme.space['2'] }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={toFoot}
        onLayout={toFoot}
        alwaysBounceVertical={false} // iOS would else drag a card that fits
        scrollEventThrottle={16}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          atFoot.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 1;
        }}
      >
        {children}
        <TouchableRipple
          onPress={onWhereTo}
          rippleColor={ripple}
          borderless
          accessibilityRole="button"
          accessibilityLabel={whereTo}
          testID="home.whereTo"
          style={{
            minHeight: tokens.layout.listRowOneLine,
            borderRadius: theme.radius.full,
            backgroundColor: theme.colors.elevation.level3,
            justifyContent: 'center',
            paddingHorizontal: theme.space['4'],
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
            <AppIcon name="action.find" color="onSurface" />
            <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
              {whereTo}
            </AppText>
          </View>
        </TouchableRipple>
        {/* 12 dp above the line and 6 below, with the card's own 8 dp gap (M11). */}
        <View
          {...hiddenFromAccessibility}
          style={{
            height: 1,
            backgroundColor: theme.colors.outlineVariant,
            marginTop: theme.space['1'],
            marginBottom: -theme.space['1'] / 2,
          }}
        />
        <TouchableRipple
          onPress={onOffer}
          rippleColor={ripple}
          accessibilityRole="button"
          accessibilityLabel={offer}
          testID="home.offerRide"
          style={{
            minHeight: theme.size.touchMin,
            justifyContent: 'center',
            paddingVertical: theme.space['1'],
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: (theme.space['3'] + theme.space['4']) / 2, // 14 dp (M11)
            }}
          >
            <View
              testID="home.offerRide.mark"
              {...hiddenFromAccessibility}
              style={{
                width: theme.space['7'] + theme.space['1'], // 36 dp (M11)
                height: theme.space['7'] + theme.space['1'],
                borderRadius: theme.radius.full,
                backgroundColor: theme.colors.primaryContainer,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppIcon name="action.offer" color="onPrimaryContainer" />
            </View>
            <AppText role="cardTitle" style={{ flex: 1, color: theme.colors.primary }}>
              {offer}
            </AppText>
            <AppIcon name="chevron.next" />
          </View>
        </TouchableRipple>
      </ScrollView>
    </View>
  );
}
