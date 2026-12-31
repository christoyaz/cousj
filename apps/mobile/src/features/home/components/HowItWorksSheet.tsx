// M11, "How CoUSJ works" (05 M11, S0-88; a11y-annotations M11 and P9; B24): the sheet a new member sees once,
// right after the first-run page. White, the title (also the sheet's accessible name), three numbered steps
// as a list, each title a header, then a filled "Got it", the only way out: no Close (S0-88). The number is
// drawn, not read, since the list gives the order. It scrolls when a large text does not fit. It takes typed
// props and calls no server; the modal sheet around it, and where "seen" is kept, come with the Home screen.
import { tokens } from '@cousj/design-tokens';
import type { Ref } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText } from '../../../ui';
import { sheetTitleRole } from '../../../ui/SheetTitle';

export interface HowItWorksSheetProps {
  /** Got it: the caller closes the sheet and records that it was seen. */
  onGotIt: () => void;
  /** The title's header, where the caller moves focus once the sheet is open (a11y-annotations P9). */
  titleRef?: Ref<View>;
}

interface StepProps {
  number: number;
  title: string;
  body: string;
}

function Step({ number, title, body }: StepProps) {
  const theme = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space['3'] }}>
      <View
        testID={`home.howItWorks.step${number}.number`}
        accessible={false}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          // A minimum, not a size, so the circle grows with a large text instead of cutting the number.
          minWidth: theme.size.stopListNode,
          minHeight: theme.size.stopListNode,
          paddingHorizontal: theme.space['1'],
          borderRadius: theme.radius.full,
          backgroundColor: theme.colors.primaryContainer,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AppText role="chip" style={{ color: theme.colors.onPrimaryContainer }}>
          {String(number)}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: theme.space['1'] }}>
        <AppText role="sectionTitle" style={{ textAlign: 'auto' }}>
          {title}
        </AppText>
        <AppText role="body" style={{ color: theme.colors.onSurfaceVariant, textAlign: 'auto' }}>
          {body}
        </AppText>
      </View>
    </View>
  );
}

export function HowItWorksSheet({ onGotIt, titleRef }: HowItWorksSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const title = t('home.howItWorks.title');
  const steps = [
    { title: t('home.howItWorks.step1.title'), body: t('home.howItWorks.step1.body') },
    { title: t('home.howItWorks.step2.title'), body: t('home.howItWorks.step2.body') },
    { title: t('home.howItWorks.step3.title'), body: t('home.howItWorks.step3.body') },
  ];
  return (
    <ScrollView
      testID="home.howItWorks"
      accessibilityLabel={title}
      style={{ backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        paddingHorizontal: tokens.layout.gutter,
        // No top padding: the sheet's 48 dp handle row is the gap (issue 1418, system-9).
        paddingBottom: theme.space['4'],
        gap: theme.space['5'],
      }}
    >
      {/* Paper's Text gives its ref no node to focus, so the header is a View around the title. */}
      <View ref={titleRef} accessible accessibilityRole="header" accessibilityLabel={title}>
        <AppText role={sheetTitleRole()} accessibilityRole="none" style={{ textAlign: 'auto' }}>
          {title}
        </AppText>
      </View>
      <View
        testID="home.howItWorks.steps"
        accessibilityRole="list"
        style={{ gap: theme.space['4'] }}
      >
        {steps.map((step, index) => (
          <Step key={step.title} number={index + 1} title={step.title} body={step.body} />
        ))}
      </View>
      <AppButton
        size="lg"
        label={t('common.gotIt')}
        onPress={onGotIt}
        testID="home.howItWorks.gotIt"
      />
    </ScrollView>
  );
}
