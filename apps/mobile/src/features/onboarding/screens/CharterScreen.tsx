// M06 "Before you start" (05 §5 M06, S0-78): the one first-run page. Top to bottom: the headline, the small
// grey line, the terms in an outlined box that scrolls on its own (a named region the screen reader enters,
// headed "Terms and conditions", its text growing with the OS text size), the two tick boxes in 36 dp rows,
// Continue (disabled until both are ticked) and Sign out. The page fills the screen; at a large text size
// the box keeps a minimum height and the page itself scrolls, so Continue and Sign out stay reachable.
// A pure screen: the texts and what Continue and Sign out do are the caller's. The box's bottom fade is
// not drawn: it needs a gradient library, a new dependency that waits for the student's answer.
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, AttestationItem } from '../../../ui';
import { OfflineNotice } from '../../connection';
import { LegalMarkdown } from '../../legal';
import { PageHeadline } from '../components/PageHeadline';

/** One legal text as the terms box shows it: its title, then its stored Markdown, drawn by LegalMarkdown. */
export interface LegalText {
  title: string;
  bodyMd: string;
}

export interface CharterScreenProps {
  /** The texts of the terms box, in order: the charter, then the privacy notice in short. */
  documents: readonly LegalText[];
  /** Called only once both boxes are ticked. */
  onContinue: () => void;
  onSignOut: () => void;
  /** True while Continue's work runs: Continue is busy and the boxes are locked. */
  submitting?: boolean;
  /** True while Sign out runs: Sign out is busy, and nothing can be ticked or accepted. */
  signingOut?: boolean;
}

export function CharterScreen({
  documents,
  onContinue,
  onSignOut,
  submitting = false,
  signingOut = false,
}: CharterScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const [accepted, setAccepted] = useState(false);
  const [adult, setAdult] = useState(false);
  const gutter = theme.space['6']; // 24 dp, as the M06 boards draw the page's margins
  const termsTitle = t('onboarding.charter.terms.title');
  return (
    <ScrollView
      testID="charter"
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: top + theme.space['6'],
        paddingBottom: bottom + theme.space['4'],
        gap: theme.space['3'],
      }}
    >
      <View style={{ paddingHorizontal: gutter, gap: theme.space['2'] }}>
        <PageHeadline text={t('onboarding.charter.title')} />
        <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'auto' }}>
          {t('onboarding.charter.intro')}
        </AppText>
      </View>
      <OfflineNotice />
      <View
        testID="charter-terms-box"
        style={{
          // The boards' proportions: three parts of the free height for the box, one for the blank
          // space under the tick boxes (M06 Android: 330 dp and 118 dp).
          flex: 3,
          // Two two-line rows: the least the box keeps when a large text leaves it no room.
          minHeight: 2 * tokens.layout.listRowTwoLine,
          marginHorizontal: gutter,
          borderWidth: 1,
          borderColor: theme.colors.outline,
          borderRadius: theme.radius.md,
          overflow: 'hidden',
        }}
      >
        <ScrollView
          testID="charter-terms"
          // Laid over the box, out of the flow: in the page's scroll view a text in the flow sized the box
          // (752 dp on the device) and pushed the tick boxes and Continue off the screen. Out of the flow,
          // the box's height comes only from flex 3 and its minimum, and the terms scroll inside it.
          style={{ position: 'absolute', inset: 0 }}
          accessibilityLabel={termsTitle}
          persistentScrollbar
          nestedScrollEnabled
          contentContainerStyle={{ padding: theme.space['4'], gap: theme.space['3'] }}
        >
          {/* The larger title in ink (cardTitle); each document's title smaller and navy (sectionTitle). */}
          <AppText
            role="cardTitle"
            accessibilityRole="header"
            style={{ color: theme.colors.onSurface }}
          >
            {termsTitle}
          </AppText>
          {documents.map((document) => (
            <View key={document.title} style={{ gap: theme.space['2'] }}>
              <AppText role="sectionTitle" style={{ color: theme.colors.primary }}>
                {document.title}
              </AppText>
              <LegalMarkdown bodyMd={document.bodyMd} headingRole="sectionTitle" />
            </View>
          ))}
        </ScrollView>
      </View>
      {/* The padding holds the rows' hitSlop: Android gives a view no touch outside its parent. */}
      <View
        testID="charter-ticks"
        style={{ paddingVertical: theme.space['2'], gap: theme.space['3'] }}
      >
        <AttestationItem
          dense
          label={t('onboarding.charter.acceptTerms')}
          checked={accepted}
          onChange={setAccepted}
          disabled={submitting || signingOut}
          testID="charter-accept"
        />
        <AttestationItem
          dense
          label={t('onboarding.age_18')}
          checked={adult}
          onChange={setAdult}
          disabled={submitting || signingOut}
          testID="charter-adult"
        />
      </View>
      {/* The blank space the boards leave between the tick boxes and Continue; none when the page scrolls. */}
      <View testID="charter-spacer" style={{ flex: 1 }} />
      <View
        testID="charter-actions"
        style={{ paddingHorizontal: gutter, gap: theme.space['2'], alignItems: 'center' }}
      >
        <View testID="charter-continue-wrap" style={{ alignSelf: 'stretch' }}>
          <AppButton
            label={t('common.continue')}
            onPress={onContinue}
            disabled={!(accepted && adult) || signingOut}
            loading={submitting}
            testID="charter-continue"
          />
        </View>
        <AppButton
          variant="text"
          label={t('common.signOut')}
          onPress={onSignOut}
          loading={signingOut}
          testID="charter-sign-out"
        />
      </View>
    </ScrollView>
  );
}
