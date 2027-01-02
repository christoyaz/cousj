// M08 "Before you drive" (05 §5 M08, S0-79, S0-81): a page in the first-run page's pattern, opened the
// first time a member offers a ride. The headline, the small grey line, the two statements to tick, two
// facts in grey with their icons, and Confirm at the bottom, disabled until both are ticked. No attested
// state and no Withdraw (S0-81). The back control is over the headline (S0-79). A pure screen: what Confirm and
// back do is the caller's.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppIcon, AppIconButton, AppText, AttestationItem } from '../../../ui';
import { OfflineNotice } from '../../connection';
import { PageHeadline } from '../components/PageHeadline';

export interface DriverAttestationScreenProps {
  /** Called only once both boxes are ticked. */
  onConfirm: () => void;
  /** Leaves the page with nothing recorded; without it no back control is drawn. */
  onBack?: () => void;
  /** True while Confirm's work runs: Confirm is busy and the boxes are locked. */
  submitting?: boolean;
}

function Fact({ icon, text, testID }: { icon: AppIconName; text: string; testID: string }) {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space['3'] }}>
      <AppIcon name={icon} size="sm" testID={`${testID}-icon`} />
      <AppText
        role="secondary"
        style={{ flex: 1, color: theme.colors.onSurfaceVariant, textAlign: 'auto' }}
      >
        {text}
      </AppText>
    </View>
  );
}

export function DriverAttestationScreen({
  onConfirm,
  onBack,
  submitting = false,
}: DriverAttestationScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const [licence, setLicence] = useState(false);
  const [insured, setInsured] = useState(false);
  const gutter = theme.space['6']; // 24 dp, as the M08 boards draw the page's margins
  return (
    <View
      testID="driver-attestation"
      style={{
        flex: 1,
        backgroundColor: theme.colors.surface,
        paddingTop: onBack === undefined ? top + theme.space['6'] : top,
        paddingBottom: bottom + theme.space['4'],
      }}
    >
      {onBack === undefined ? null : (
        <View
          testID="driver-back-row"
          style={{
            paddingHorizontal: theme.space['1'],
            alignItems: 'flex-start',
            justifyContent: 'center',
            // The small top bar's height on Android (07 §5.12), as the M08 board leaves room for it.
            minHeight: Platform.OS === 'ios' ? theme.size.touchMin : 64,
          }}
        >
          <AppIconButton
            icon="back"
            accessibilityLabel={t('common.back.a11y')}
            onPress={onBack}
            testID="driver-back"
          />
        </View>
      )}
      <ScrollView
        testID="driver-attestation-content"
        contentContainerStyle={{ gap: theme.space['3'] }}
        style={{ flex: 1 }}
      >
        <View style={{ paddingHorizontal: gutter, gap: theme.space['2'] }}>
          <PageHeadline text={t('profile.driver.title')} />
          <AppText
            role="caption"
            style={{ color: theme.colors.onSurfaceVariant, textAlign: 'auto' }}
          >
            {t('profile.driver.intro')}
          </AppText>
        </View>
        <OfflineNotice loaded={false} />
        {/* The padding holds the rows' hitSlop: Android gives a view no touch outside its parent. */}
        <View style={{ paddingVertical: theme.space['2'], gap: theme.space['3'] }}>
          <AttestationItem
            dense
            label={t('profile.driver.licence')}
            checked={licence}
            onChange={setLicence}
            disabled={submitting}
            testID="driver-licence"
          />
          <AttestationItem
            dense
            label={t('profile.driver.insurance')}
            checked={insured}
            onChange={setInsured}
            disabled={submitting}
            testID="driver-insured"
          />
        </View>
        <View style={{ paddingHorizontal: gutter, gap: theme.space['3'] }}>
          <Fact
            icon="noDocuments"
            text={t('profile.driver.noDocuments')}
            testID="driver-fact-documents"
          />
          <Fact
            icon="positionRing"
            text={t('profile.driver.position')}
            testID="driver-fact-position"
          />
        </View>
      </ScrollView>
      <View
        testID="driver-confirm-wrap"
        style={{ alignSelf: 'stretch', paddingHorizontal: gutter, paddingTop: theme.space['3'] }}
      >
        <AppButton
          label={t('profile.driver.confirm')}
          onPress={onConfirm}
          disabled={!(licence && insured)}
          loading={submitting}
          testID="driver-confirm"
        />
      </View>
    </View>
  );
}
