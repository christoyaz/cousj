// ChatComposer (07 §5.8; 05 M42, S0-120): the "Message" field, an AppTextField that is multi-line and takes
// 1,000 UTF-16 units (05 M42's as-built note), its counter shown from 800 (05 M42), and the round navy send
// button, disabled while the draft holds no words or a send runs. No attachment button (no photos,
// APP-CONCEPT). The phone-number hint of 05 P2 comes later (decisions log, B35).
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIconButton } from './AppIconButton';
import { AppTextField } from './AppTextField';

export const CHAT_MAX = 1000;
const COUNTER_FROM = 800;

/**
 * The draft cut at CHAT_MAX UTF-16 units, as the field and the phone's own limit count, by whole code
 * points: one that does not fit is left out whole, and a lone half of a pair, which a cut by units leaves
 * behind, is dropped (review of B35). From 800 units on, the field's own cut and the phone's come first;
 * below 800 this cut, by code point, is the only one. Either way no code point is split, but a flag, ZWJ
 * or keycap sequence can be cut at the limit. Nothing after a code point that does not fit is kept.
 */
function cutDraft(text: string): string {
  let kept = '';
  for (const character of text) {
    const lone = character.length === 1 && character >= '\uD800' && character <= '\uDFFF';
    if (lone) continue;
    if (kept.length + character.length > CHAT_MAX) break;
    kept += character;
  }
  return kept;
}

export interface ChatComposerProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  /** True while a send runs. */
  sending?: boolean;
  testID?: string;
}

export function ChatComposer({
  value,
  onChangeText,
  onSend,
  sending = false,
  testID = 'chat-composer',
}: ChatComposerProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: theme.space['2'],
        paddingVertical: theme.space['2'],
        paddingHorizontal: theme.space['4'],
        borderTopWidth: 1,
        borderTopColor: theme.colors.outlineVariant,
      }}
    >
      <View style={{ flex: 1 }}>
        <AppTextField
          label={t('chat.composer.placeholder')}
          value={value}
          multiline
          pill
          // The counter (and the field's own limit) shows from 800; below it the draft is cut here.
          maxLength={value.length >= COUNTER_FROM ? CHAT_MAX : undefined}
          onChangeText={(text) => onChangeText(cutDraft(text))}
          testID={`${testID}-field`}
        />
      </View>
      <AppIconButton
        icon="send"
        filled
        accessibilityLabel={t('chat.composer.send.a11y')}
        onPress={onSend}
        disabled={sending || value.trim() === ''}
        testID={`${testID}-send`}
      />
    </View>
  );
}
