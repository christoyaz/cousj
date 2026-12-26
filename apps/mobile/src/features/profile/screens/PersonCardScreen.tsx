// M35, the person card (05 M35; 07 §12.2; S0-34..S0-38, S0-58; the S8-TripPage and S1-People boards): the
// full name as the sheet header, VerifiedBadge's `card` ("✓ Verified" over "Has completed a trip on CoUSJ")
// only when the read model's boolean is true, read as one focus stop, and nothing in its place otherwise,
// the plain line "Signed in with a USJ account" for every member, the faculty only when the member added it
// (the one place riders see it, S0-36), this trip's weekly days for a series ("Drives this trip every
// Monday") and nothing for a one-off trip, then Report and Block as two equal tonal pills side by side (the
// S1-People board, S0-39, redrawn S0-60). Never a role (S0-19). The content only: the route wraps it in the
// sheet (AppBottomSheet, B27) and reads `get_person_card`, or the cached search row for a prospect, whose
// card has Report alone (05 M35).
import type { PersonCard } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import type { AppIconName } from '@cousj/design-tokens/icons';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppText, Avatar, VerifiedBadge } from '../../../ui';
import { SheetTitle } from '../../../ui/SheetTitle';

export interface PersonCardScreenProps {
  fullName: string;
  /** `get_person_card`'s boolean `verified` (03 DL-19, 02 §5.5): never a date or a reason. */
  verified: boolean;
  /** The faculty the member added on their own profile, as its label; null when none (a prospect's card). */
  faculty: string | null;
  /** The context trip's weekday when it belongs to a weekly series ("Monday"); null for a one-off trip. */
  weeklyDays: string | null;
  /** X4 (07 §12.2 RatingSummary): nothing when null or left out. */
  rating?: PersonCard['rating'];
  /** X4 (07 §12.2 ReliabilityCounts): neutral counts, never red, no score. */
  reliability?: PersonCard['reliability'];
  /** Report (B39); left out where Report does not exist yet, and then no action row is drawn. */
  onReport?: () => void;
  /** Left out for a prospect, who has nothing to block yet (05 M35). */
  onBlock?: () => void;
  /** As a sheet: its visible Close (a11y P9, G8: no drag-only way out). */
  onClose?: () => void;
}

function Line({ icon, text, muted }: { icon: AppIconName; text: string; muted?: boolean }) {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['3'] }}>
      <AppIcon name={icon} size="sm" />
      <AppText
        role="secondary"
        style={{
          flex: 1,
          color: muted === true ? theme.colors.onSurfaceVariant : theme.colors.onSurface,
        }}
      >
        {text}
      </AppText>
    </View>
  );
}

export function PersonCardScreen({
  fullName,
  verified,
  faculty,
  weeklyDays,
  rating,
  reliability,
  onReport,
  onBlock,
  onClose,
}: PersonCardScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  // The mark and its line are one focus stop, named as the a11y annotation of M35 writes it.
  const verifiedName = `${t('common.verified')}. ${t('person.verifiedExplainer')}`;
  return (
    <View style={{ paddingVertical: theme.space['4'] }}>
      <View style={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space['4'] }}>
          <Avatar name={fullName} size="lg" />
          <View style={{ flex: 1, gap: theme.space['1'] }}>
            <SheetTitle title={fullName} />
            {verified ? (
              <View accessible accessibilityLabel={verifiedName}>
                <VerifiedBadge verified variant="card" />
              </View>
            ) : null}
          </View>
        </View>
        {rating == null ? null : (
          <View
            accessible
            accessibilityLabel={t('ratings.mine.average.a11y', {
              average: rating.average.toFixed(1),
              count: rating.count,
            })}
          >
            <Line
              icon="rating.on"
              text={t('person.rating', {
                average: rating.average.toFixed(1),
                count: rating.count,
              })}
            />
          </View>
        )}
        <Line icon="usjAccount" text={t('person.signedInWithUsj')} />
        {faculty === null ? null : <Line icon="faculty" text={faculty} />}
        {weeklyDays === null ? null : (
          <Line icon="repeat" text={t('person.drivesThisTrip', { days: weeklyDays })} />
        )}
        {reliability === undefined ? null : (
          <>
            <Line
              icon="lateCancel"
              muted
              text={t('person.reliability.lateCancellations', {
                count: reliability.lateCancellations,
              })}
            />
            <Line
              icon="absent"
              muted
              text={t('person.reliability.noShows', { count: reliability.noShows })}
            />
            <Line
              icon="promise.risk"
              muted
              text={t('person.reliability.lateArrivals', { count: reliability.lateArrivals })}
            />
          </>
        )}
      </View>
      {onReport === undefined && onBlock === undefined ? null : (
        <View
          testID="person-actions"
          style={{
            flexDirection: 'row',
            gap: theme.space['2'],
            paddingHorizontal: tokens.layout.gutter,
            paddingTop: theme.space['4'],
          }}
        >
          {onReport === undefined ? null : (
            <View style={{ flex: 1 }}>
              <AppButton
                label={t('person.actions.report')}
                icon="report"
                variant="secondary"
                onPress={onReport}
                testID="person-report"
              />
            </View>
          )}
          {onBlock === undefined ? null : (
            <View style={{ flex: 1 }}>
              <AppButton
                label={t('person.actions.block')}
                icon="block"
                variant="secondary"
                onPress={onBlock}
                testID="person-block"
              />
            </View>
          )}
        </View>
      )}
      {onClose === undefined ? null : (
        <View style={{ paddingHorizontal: tokens.layout.gutter, paddingTop: theme.space['4'] }}>
          <AppButton
            variant="tertiary"
            size="lg"
            label={t('common.close')}
            onPress={onClose}
            testID="person-close"
          />
        </View>
      )}
    </View>
  );
}
