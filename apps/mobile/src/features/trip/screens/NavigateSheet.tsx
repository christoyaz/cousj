// M37's chooser (05 M37 as amended by S0-114; 04 §4.4): the sheet "Navigate with", shown only while no app is
// saved. Google Maps takes every stop left ("All 3 stops"; "The next 4 stops" when the URL cannot hold them
// all), Waze the next stop only, and on Android "Other app" the next stop (the `geo:` intent). Under the rows
// the two short lines: "We'll remember it. You can change it in Settings." and "The stop locations go to the
// app you choose." No "Remember my choice" checkbox, no longer notes. A failed hand-over shows its sentence
// above the rows. A visible Close (no drag-only dismissal). Fed by props: the route reads the stops and opens
// the app; a stop's label is never drawn here (a member's name stays out of this sheet).
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, ListRow, StatusStrip } from '../../../ui';
import type { NavApp } from '../nav-preference';
import { SheetTitle } from '../../../ui/SheetTitle';

export interface NavigateSheetProps {
  /** The stops left, the trip's end included. */
  stopsLeft: number;
  /** How many of them Google Maps takes in one link (navigate.ts `covers`). */
  googleCovers: number;
  /** "Other app" is Android's alone. */
  android: boolean;
  onChoose: (app: NavApp) => void;
  onClose: () => void;
  /** Shown above the rows: the hand-over failed. */
  failed?: boolean;
  /** A hand-over is running: the rows take no second press. */
  busy?: boolean;
}

export function NavigateSheet({
  stopsLeft,
  googleCovers,
  android,
  onChoose,
  onClose,
  failed = false,
  busy = false,
}: NavigateSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const grey = { color: theme.colors.onSurfaceVariant };
  const googleDetail =
    googleCovers < stopsLeft
      ? t('tripday.navigate.google.some', { count: googleCovers })
      : t('tripday.navigate.google.all', { count: googleCovers });
  const nextOnly = t('tripday.navigate.nextOnly');
  // Each app's row (issue 1418, day-safety-6): a generic glyph on a grey tile, never a company's logo, and the
  // mark that says the row opens another app.
  const side = theme.space['8'];
  const face = (app: 'google' | 'waze' | 'other') => ({
    chevron: false,
    minHeight: side + theme.space['5'],
    leading: (
      <View
        testID={`tripday.navigate.${app}.tile`}
        style={{
          width: side,
          height: side,
          borderRadius: theme.radius.tile,
          backgroundColor: theme.colors.elevation.level3,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AppIcon name={`nav.${app}`} />
      </View>
    ),
    trailing: (
      <View testID={`tripday.navigate.${app}.out`}>
        <AppIcon name="openExternal" size="sm" color="onSurfaceVariant" />
      </View>
    ),
  });
  return (
    <View
      testID="tripday.navigate"
      style={{
        backgroundColor: theme.colors.surface,
        paddingHorizontal: tokens.layout.gutter,
        // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
        paddingBottom: theme.space['4'],
        gap: theme.space['4'],
      }}
    >
      <SheetTitle title={t('tripday.navigate.title')} />
      {failed ? <StatusStrip kind="error" text={t('tripday.navigate.failed')} /> : null}
      <View>
        <ListRow
          divider
          title={t('tripday.navigate.google')}
          supporting={googleDetail}
          {...face('google')}
          disabled={busy}
          onPress={() => {
            onChoose('google_maps');
          }}
          testID="tripday.navigate.google"
        />
        <ListRow
          divider
          title={t('tripday.navigate.waze')}
          supporting={nextOnly}
          {...face('waze')}
          disabled={busy}
          onPress={() => {
            onChoose('waze');
          }}
          testID="tripday.navigate.waze"
        />
        {android ? (
          <ListRow
            divider
            title={t('tripday.navigate.other')}
            supporting={nextOnly}
            {...face('other')}
            disabled={busy}
            onPress={() => {
              onChoose('other');
            }}
            testID="tripday.navigate.other"
          />
        ) : null}
      </View>
      <View>
        <AppText role="secondary" style={grey}>
          {t('tripday.navigate.remember')}
        </AppText>
        <AppText role="secondary" style={grey}>
          {t('tripday.navigate.disclosure')}
        </AppText>
      </View>
      <AppButton
        variant="tertiary"
        size="lg"
        label={t('common.close')}
        onPress={onClose}
        testID="tripday.navigate.close"
      />
    </View>
  );
}
