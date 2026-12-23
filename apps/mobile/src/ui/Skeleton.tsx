// Skeleton (07 §5.11 "Loading", S0-70; 05 §4.1 S-LOAD, §4.6): the placeholder of a first load with nothing
// cached. It shows only after 300 ms, so a fast answer never flashes: until then, and when it is unmounted
// before, it draws nothing and says nothing. Then it draws rows shaped like the row they stand for, a
// TripRow: a white card, the 44 dp row tile and three bars (the place, the time, the person) in the
// `skeleton` colour, all hidden from the screen reader. "Loading <screen title>" is said once per sentence,
// politely (05 §14, 4.1.3; as StatusStrip): the placeholder is a polite live region on Android and one
// queued announcement on iOS, said again only when the screen title changes. A screen that is no list of
// trips takes its own form (05 §4.1 S-LOAD: "shaped like the final layout"): `tripCard` is M23's (the two
// times, the divider, the driver row), and `profile` is M15's, the centred
// header (the round avatar, the name, Edit profile) and then one-line rows, each its icon and its label, on
// the page with no card (the S11-Profile board; B26). It is static in this part,
// which is also 07's reduced-motion form; the pulse to `skeletonHighlight` comes with the first animated
// piece.
import { tokens } from '@cousj/design-tokens';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { Card } from './Card';
import { hiddenFromAccessibility } from './state';

/** The trip card's bars, in dp: each time under its label, the driver's name and the seats chip. */
const CARD_PICKUP = [
  { width: 48, height: 12 },
  { width: 120, height: 18 },
] as const;
const CARD_ARRIVAL = [
  { width: 56, height: 12 },
  { width: 44, height: 18 },
] as const;
const CARD_LEAVES = { width: 160, height: 18 } as const;
const CARD_NAME = { width: 120, height: 14 } as const;
const CARD_SEATS_WIDTH = 64;

/** 07 §5.11, 05 §4.1 S-LOAD: "shown after 300 ms (no flash for fast responses)". */
const SHOW_AFTER_MS = 300;

/**
 * 07 §5.11 "Loading" (S0-70): a row's three bars as the S3-States board draws them, in dp: the place, the
 * time and the person. No token holds a bar's size.
 */
const BARS = [
  { width: 150, height: 14 },
  { width: 200, height: 12 },
  { width: 80, height: 12 },
] as const;

/** TripRow's row: 07 §5.5's "at least 72 dp" (layout.listRowTwoLine), less the card's padding. */
const ROW_MIN = tokens.layout.listRowTwoLine - 2 * tokens.layout.cardPadding;

/** M15's bars, in dp: the name under the avatar, and a row's label. No token holds a bar's size. */
const PROFILE_NAME = { width: 160, height: 16 } as const;
const PROFILE_ROW = { width: 160, height: 14 } as const;
/** The outlined Edit profile button's width, in dp; its height is size.buttonMd. */
const PROFILE_BUTTON_WIDTH = 120;

export interface SkeletonProps {
  /** The screen's title, already translated ("Trips"): it is said as "Loading Trips". */
  screen: string;
  /** How many placeholder rows to draw. */
  rows: number;
  /** The final layout's form: trip rows (the default), trip cards (M23; `Leaves` from a campus, one line), or M15's header and rows. */
  layout?: 'tripRows' | 'tripCard' | 'tripCardLeaves' | 'profile';
  testID?: string;
}

export function Skeleton({
  screen,
  rows,
  layout = 'tripRows',
  testID = 'skeleton',
}: SkeletonProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  const label = t('common.loading.a11y', { screen });

  useEffect(() => {
    const timer = setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (shown && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(label, { queue: true });
    }
  }, [shown, label]);

  if (!shown) return null;
  const shape = { backgroundColor: theme.colors.skeleton };
  const bar = (size: { width: number; height: number }) => (
    <View
      testID={`${testID}-bar`}
      style={{ ...shape, ...size, maxWidth: '100%', borderRadius: theme.radius.full }}
    />
  );
  if (layout === 'profile') {
    return (
      <View testID={testID} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
        <View {...hiddenFromAccessibility}>
          <View
            style={{
              alignItems: 'center',
              gap: theme.space['2'],
              paddingVertical: theme.space['4'],
            }}
          >
            <View
              testID={`${testID}-avatar`}
              style={{
                ...shape,
                width: theme.size.avatarLg,
                height: theme.size.avatarLg,
                borderRadius: theme.radius.full,
              }}
            />
            {bar(PROFILE_NAME)}
            <View
              testID={`${testID}-button`}
              style={{
                ...shape,
                marginTop: theme.space['2'],
                width: PROFILE_BUTTON_WIDTH,
                height: theme.size.buttonMd,
                borderRadius: theme.radius.full,
              }}
            />
          </View>
          {Array.from({ length: rows }, (_, row) => (
            <View
              key={row}
              testID={`${testID}-row`}
              style={{
                minHeight: tokens.layout.listRowOneLine,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space['4'],
              }}
            >
              <View
                testID={`${testID}-icon`}
                style={{
                  ...shape,
                  width: theme.size.iconMd,
                  height: theme.size.iconMd,
                  borderRadius: theme.radius.xs,
                }}
              />
              {bar(PROFILE_ROW)}
            </View>
          ))}
        </View>
      </View>
    );
  }
  if (layout === 'tripCard' || layout === 'tripCardLeaves') {
    const column = (bars: typeof CARD_PICKUP | typeof CARD_ARRIVAL, end = false) => (
      <View style={{ gap: theme.space['2'], alignItems: end ? 'flex-end' : 'flex-start' }}>
        {bars.map((size) => (
          <View key={size.height}>{bar(size)}</View>
        ))}
      </View>
    );
    return (
      <View testID={testID} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
        <View
          testID={`${testID}-cards`}
          style={{ gap: theme.space['3'] }}
          {...hiddenFromAccessibility}
        >
          {Array.from({ length: rows }, (_, row) => (
            <Card key={row} outlined testID={`${testID}-row`}>
              <View style={{ gap: theme.space['3'] }}>
                <View
                  testID={`${testID}-times`}
                  style={{ flexDirection: 'row', justifyContent: 'space-between' }}
                >
                  {layout === 'tripCardLeaves' ? (
                    bar(CARD_LEAVES)
                  ) : (
                    <>
                      {column(CARD_PICKUP)}
                      {column(CARD_ARRIVAL, true)}
                    </>
                  )}
                </View>
                <View
                  testID={`${testID}-divider`}
                  style={{ height: 1, backgroundColor: theme.colors.outlineVariant }}
                />
                <View
                  testID={`${testID}-driver`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}
                >
                  <View
                    testID={`${testID}-avatar`}
                    style={{
                      ...shape,
                      width: theme.size.avatarMd,
                      height: theme.size.avatarMd,
                      borderRadius: theme.radius.full,
                    }}
                  />
                  <View style={{ flex: 1 }}>{bar(CARD_NAME)}</View>
                  {bar({ width: CARD_SEATS_WIDTH, height: theme.size.badgeHeight })}
                  <View
                    testID={`${testID}-chevron`}
                    style={{
                      ...shape,
                      width: theme.size.iconMd,
                      height: theme.size.iconMd,
                      borderRadius: theme.radius.xs,
                    }}
                  />
                </View>
              </View>
            </Card>
          ))}
        </View>
      </View>
    );
  }
  return (
    <View testID={testID} accessible accessibilityLabel={label} accessibilityLiveRegion="polite">
      {/* 8 between the cards, as between the trips of one day (07 §5.5, S0-71). */}
      <View style={{ gap: theme.space['2'] }} {...hiddenFromAccessibility}>
        {Array.from({ length: rows }, (_, row) => (
          <Card key={row} testID={`${testID}-row`}>
            <View
              style={{
                minHeight: ROW_MIN,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.space['3'],
              }}
            >
              <View
                testID={`${testID}-tile`}
                style={{
                  ...shape,
                  width: theme.size.iconTileRow,
                  height: theme.size.iconTileRow,
                  borderRadius: theme.radius.tile,
                }}
              />
              <View style={{ flex: 1, gap: theme.space['2'] }}>
                {BARS.map((bar) => (
                  <View
                    key={bar.width}
                    testID={`${testID}-bar`}
                    style={{
                      ...shape,
                      width: bar.width,
                      height: bar.height,
                      // A bar never leaves a narrow row.
                      maxWidth: '100%',
                      borderRadius: theme.radius.full,
                    }}
                  />
                ))}
              </View>
            </View>
          </Card>
        ))}
      </View>
    </View>
  );
}
