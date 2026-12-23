// The chat's ⋯ menu (05 M42 Actions: "header menu: Report member"; S0-127): a sheet's content over the chat with
// one row, "Report <full name>", and a visible Close (no drag-only way out, G8). Block joins it with M63's route.
// Like ReportSheet it is the content only: the modal, the scrim and the focus come from the ModalSheet around it.
import { tokens } from '@cousj/design-tokens';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, ListRow } from '../../../ui';

export interface MemberMenuSheetProps {
  /** The member's full name (05 identity rules: a ride context shows the full name). */
  personName: string;
  /** Opens the report sheet. */
  onReport: () => void;
  onClose: () => void;
}

export function MemberMenuSheet({ personName, onReport, onClose }: MemberMenuSheetProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  return (
    <View
      testID="member-menu"
      style={{
        paddingTop: theme.space['2'],
        paddingBottom: theme.space['3'],
        gap: theme.space['3'],
      }}
    >
      <ListRow
        title={t('report.title', { name: personName })}
        onPress={onReport}
        testID="member-menu-report"
      />
      <View style={{ paddingHorizontal: tokens.layout.gutter }}>
        <AppButton
          size="lg"
          variant="tertiary"
          label={t('common.close')}
          onPress={onClose}
          testID="member-menu-close"
        />
      </View>
    </View>
  );
}
