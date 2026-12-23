// M39 for the driver (05 M39, S0-115): ConfirmSheet over the trip day. "Mark Maya Khoury as absent?" (the full name,
// CLAUDE.md) with one line, "Maya Khoury can contest within 24 h.", Mark absent (filled red) over Cancel. No trip
// line, no reliability text, no money (the help pages carry them). With no name from the server it says "this
// passenger". Fed by props: the trip day sends the mark, and shows the server's refusal in its peek.
import { useTranslation } from 'react-i18next';
import { ConfirmSheet } from '../../../ui';

export interface AbsentSheetProps {
  visible: boolean;
  /** The passenger's full name; null when the server shows none. */
  name: string | null;
  /** Mark absent. */
  onConfirm: () => void;
  /** Cancel, the scrim, back and a swipe down. */
  onCancel: () => void;
}

export function AbsentSheet({ visible, name, onConfirm, onCancel }: AbsentSheetProps) {
  const { t } = useTranslation();
  return (
    <ConfirmSheet
      visible={visible}
      title={
        name === null
          ? t('tripday.absent.sheet.title.anon')
          : t('tripday.absent.sheet.title', { name })
      }
      body={
        name === null
          ? t('tripday.absent.sheet.body.anon')
          : t('tripday.absent.sheet.body', { name })
      }
      confirm={{ label: t('tripday.absent.sheet.confirm'), destructive: true, onPress: onConfirm }}
      cancelLabel={t('common.cancel')}
      onCancel={onCancel}
      testID="tripday.absent.sheet"
    />
  );
}
