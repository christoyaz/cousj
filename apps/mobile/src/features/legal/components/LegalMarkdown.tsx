// M66's renderer (05 §5 M66; 05 §2's note as built, B26): a legal text's bodyMd, parsed by lib/markdown-lite,
// drawn as plain React Native text. No WebView and no HTML: a <Text> shows what it is given and runs
// nothing (08 BR-10.2). Headings are headers at the token roles (level 1 screenTitle, 2 cardTitle, 3
// sectionTitle); a paragraph is body text; a bullet is its text behind a decorative dot, read as the text
// alone; bold is the platform's emphasized weight (the cardTitle role's). A link is the parser's https link
// only, drawn as a link in the `link` colour: a press asks first, naming the host it leads to, and opens
// the system browser only on "Open" (08 BR-10.2: "opened only after confirmation, https: only"). Any other
// link the parser left as text. Text grows with the OS size (AppText) and every colour is the theme's.
// An inline link is exempt from the 48 dp target (WCAG 2.5.8, "inline"): it sits in a sentence. This
// waits for the student's answer (05 §13's note as built; decisions log, Thu 3 Dec 2026).
import { tokens } from '@cousj/design-tokens';
import { Alert, Linking, Platform, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import {
  parseMarkdownLite,
  type MarkdownBlock,
  type MarkdownSpan,
} from '../../../lib/markdown-lite';
import { useAppTheme } from '../../../theme/theme';
import { AppText, type TextRole } from '../../../ui';
import { textStyle } from '../../../ui/AppText';

const HEADING_ROLE: Record<1 | 2 | 3, TextRole> = {
  1: 'screenTitle',
  2: 'cardTitle',
  3: 'sectionTitle',
};

const OS = Platform.OS === 'ios' ? 'ios' : 'android';
/** The body's line: the dot sits in the middle of a bullet's first line. */
const BODY_LINE = tokens.font.role.body[OS].lineHeight;

export interface LegalMarkdownProps {
  /** A legal document's stored Markdown, as get_legal_document returns it. */
  bodyMd: string;
  /** One role for every heading, where the text sits under a title of its own (M06's terms box). */
  headingRole?: TextRole;
  testID?: string;
}

export function LegalMarkdown({
  bodyMd,
  headingRole,
  testID = 'legal-markdown',
}: LegalMarkdownProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const ink = { color: theme.colors.onSurface };
  // The platform's emphasized weight: Medium on Android, Semibold on iOS (07 §3.3).
  const { fontWeight, fontFamily } = textStyle(
    'cardTitle',
    Platform.OS === 'ios' ? 'ios' : 'android',
  );

  const confirmOpen = (url: string, host: string): void => {
    Alert.alert(t('legal.link.title'), t('legal.link.message', { host }), [
      { text: t('legal.link.cancel'), style: 'cancel' },
      {
        text: t('legal.link.open'),
        // The system browser; a refusal (no browser) leaves the page as it is.
        onPress: () => void Linking.openURL(url).catch(() => undefined),
      },
    ]);
  };

  const span = (part: MarkdownSpan, key: number) => {
    if (part.kind === 'text') return part.text;
    if (part.kind === 'bold') {
      return (
        <Text key={key} style={{ fontWeight, ...(fontFamily && { fontFamily }) }}>
          {part.text}
        </Text>
      );
    }
    return (
      <Text
        key={key}
        accessibilityRole="link"
        onPress={() => confirmOpen(part.url, part.host)}
        style={{ color: theme.colors.link, textDecorationLine: 'underline' }}
      >
        {part.text}
      </Text>
    );
  };

  const block = (part: MarkdownBlock, key: number) => {
    const spans = part.spans.map(span);
    if (part.kind === 'heading') {
      return (
        <AppText
          key={key}
          role={headingRole ?? HEADING_ROLE[part.level]}
          accessibilityRole="header"
          style={ink}
        >
          {spans}
        </AppText>
      );
    }
    if (part.kind === 'paragraph') {
      return (
        <AppText key={key} role="body" style={ink}>
          {spans}
        </AppText>
      );
    }
    return (
      <View key={key} style={{ flexDirection: 'row', gap: theme.space['3'] }}>
        <View
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ height: BODY_LINE, justifyContent: 'center' }}
        >
          <View
            testID={`${testID}-bullet-dot`}
            style={{
              width: theme.space['2'],
              height: theme.space['2'],
              borderRadius: theme.radius.full,
              backgroundColor: theme.colors.onSurfaceVariant,
            }}
          />
        </View>
        <AppText role="body" style={[ink, { flex: 1 }]}>
          {spans}
        </AppText>
      </View>
    );
  };

  return (
    <View testID={testID} style={{ gap: theme.space['3'] }}>
      {parseMarkdownLite(bodyMd).map(block)}
    </View>
  );
}
