// The driver's pickup-code entry on M36's peek (03 BK-5; DS-07): the passenger's four digits, typed at the pickup,
// and « Board by code ». The field takes digits only (anything else is dropped as it is typed) and the button opens
// at four. After the server closed the code (five wrong tries) the field is gone and « Picked up without code »
// stays: it boards the seat but never earns the passenger the mark. On a seat the passenger already boarded the
// code is the only thing left, so « Not now » lets the driver move on. The server checks everything; this only types.
// The field goes away after any answer, so each button closes the keyboard while the field is still there: as it
// unmounts has to happen in a layout cleanup (AppTextField), so the press does it too.
import { useState } from 'react';
import { Keyboard, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppTextField } from '../../../ui';

const DIGITS = 4;

export interface CodeEntryProps {
  locked: boolean;
  busy: boolean;
  onSubmit: (digits: string) => void;
  onWithoutCode: () => void;
  /** « Not now », for a seat the passenger boarded: only the code is left there, and the driver may move on. */
  onSkip?: (() => void) | undefined;
}

export function CodeEntry({ locked, busy, onSubmit, onWithoutCode, onSkip }: CodeEntryProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [digits, setDigits] = useState('');
  const closing = (action: () => void) => () => {
    Keyboard.dismiss();
    action();
  };
  if (locked) {
    return (
      <AppButton
        label={t('tripday.code.without')}
        variant="secondary"
        disabled={busy}
        onPress={closing(onWithoutCode)}
        testID="tripday.code.without"
      />
    );
  }
  return (
    <View style={{ gap: theme.space['2'] }}>
      <AppTextField
        label={t('tripday.code.label')}
        value={digits}
        onChangeText={(text) => setDigits(text.replace(/\D/g, '').slice(0, DIGITS))}
        keyboardType="number-pad"
        testID="tripday.code.field"
      />
      <AppButton
        label={t('tripday.code.submit')}
        variant="primary"
        disabled={busy || digits.length !== DIGITS}
        onPress={closing(() => onSubmit(digits))}
        testID="tripday.code.submit"
      />
      {onSkip === undefined ? null : (
        <AppButton
          label={t('tripday.code.skip')}
          variant="tertiary"
          disabled={busy}
          onPress={closing(onSkip)}
          testID="tripday.code.skip"
        />
      )}
    </View>
  );
}
