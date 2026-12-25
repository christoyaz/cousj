// M39 for the driver (05 M39, S0-115): ConfirmSheet over the trip day. "Mark Maya Khoury as absent?" (the full name,
// CLAUDE.md) with one line, "Maya Khoury can contest within 24 h." (the window is the server's `contest.window`,
// read by the screen: 24 h by default, 3 min in the demo; before it is known the line says no length), Mark absent
// (filled red) over Cancel. No trip
// line, no reliability text, no money (the help pages carry them). With no name from the server it says "this
// passenger". Fed by props: the trip day sends the mark, and shows the server's refusal in its peek.
import { useTranslation } from 'react-i18next';
import { useContestWindowText } from '../useContestWindowText';
import { ConfirmSheet } from '../../../ui';

export interface AbsentSheetProps {
  visible: boolean;
  /** The passenger's full name; null when the server shows none. */
  name: string | null;
  /** The contest window in minutes (the server's setting); null while it is not known. */
  contestMinutes: number | null;
  /** Mark absent. */
  onConfirm: () => void;
  /** Cancel, the scrim, back and a swipe down. */
  onCancel: () => void;
}

export function AbsentSheet({
  visible,
  name,
  contestMinutes,
  onConfirm,
  onCancel,
}: AbsentSheetProps) {
  const { t } = useTranslation();
  const window = useContestWindowText(contestMinutes);
  const body =
    window === null
      ? name === null
        ? t('tripday.absent.sheet.body.anon.open')
        : t('tripday.absent.sheet.body.open', { name })
      : name === null
        ? t('tripday.absent.sheet.body.anon', { window })
        : t('tripday.absent.sheet.body', { name, window });
  return (
    <ConfirmSheet
      visible={visible}
      title={
        name === null
          ? t('tripday.absent.sheet.title.anon')
          : t('tripday.absent.sheet.title', { name })
      }
      body={body}
      confirm={{ label: t('tripday.absent.sheet.confirm'), destructive: true, onPress: onConfirm }}
      cancelLabel={t('common.cancel')}
      onCancel={onCancel}
      testID="tripday.absent.sheet"
    />
  );
}
