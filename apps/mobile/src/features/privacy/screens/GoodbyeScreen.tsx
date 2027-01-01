// The page after a scheduled deletion (05 M61, as built; B43): the member is already signed out on this phone. It
// says the account is being deleted and by when (by day 10, in Beirut time, never before day 7), with one button to the
// sign-in page. A missing or unreadable date leaves the date out; nothing here is a promise the server did not make.
import { ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDate } from '../../../lib/time';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText } from '../../../ui';

export interface GoodbyeScreenProps {
  /** The due date the server answered (an ISO instant), from the route's params. */
  due?: string | undefined;
  onDone: () => void;
}

export function GoodbyeScreen({ due, onDone }: GoodbyeScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const at = due === undefined || due === '' ? null : new Date(due);
  const date = at !== null && !Number.isNaN(at.getTime()) ? formatDate(at) : null;

  return (
    // It scrolls: at large text the words alone are taller than a small phone.
    <ScrollView
      testID="privacy-goodbye"
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: 'center',
        gap: theme.space['4'],
        paddingHorizontal: theme.space['4'],
        paddingTop: top + theme.space['4'],
        paddingBottom: bottom + theme.space['4'],
      }}
    >
      <AppText
        role="screenTitle"
        accessibilityRole="header"
        style={{ color: theme.colors.onSurface }}
      >
        {t('privacy.delete.goodbye.title')}
      </AppText>
      <AppText role="body" style={{ color: theme.colors.onSurface }}>
        {date === null
          ? t('privacy.delete.goodbye.bodyNoDate')
          : t('privacy.delete.goodbye.body', { date })}
      </AppText>
      <AppButton
        label={t('privacy.delete.goodbye.done')}
        onPress={onDone}
        testID="privacy-goodbye-done"
      />
    </ScrollView>
  );
}
