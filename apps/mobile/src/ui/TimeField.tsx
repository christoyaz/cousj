// TimeField (07 §5.2: a read-only AppTextField and `@react-native-community/datetimepicker`, ADR 0012; 05
// M16): a button named by its label, its value the time ("07:30"), drawn as the outlined field with the clock
// at its end (the red error mark in its place while in error). A press opens the phone's own picker (UI-1:
// Android's Material dialog, iOS wheels under the field until pressed again, an empty field taking the time
// they show), 24 hours (Android's is24Hour, the iOS locale en-GB), set to Asia/Beirut so that the time
// shown and the instant returned are Beirut times whatever the phone's zone. It answers with the picked time
// as "HH:MM". An error shows under the field (AppTextField) and is read as the button's hint. S0-101: no
// standing helper text, so the 05:00 – 22:59 window of 07 §5.2 is not shown. With no time, the value is the
// empty text, never left out (the device run of B28: Android read an emptied field's old time).
import DateTimePicker from '@react-native-community/datetimepicker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { formatTime } from '../lib/time';
import { useAppTheme } from '../theme/theme';
import { AppTextField } from './AppTextField';
import { withAlpha } from './colour';
import { RIPPLE } from './state';

export interface TimeFieldProps {
  label: string;
  /** "HH:MM", Beirut; null until chosen. */
  value: string | null;
  /** The instant the picker opens at. */
  pickerStart: Date;
  onChange: (time: string) => void;
  error?: string;
  testID?: string;
}

const ignore = () => undefined;

export function TimeField({
  label,
  value,
  pickerStart,
  onChange,
  error,
  testID = 'time-field',
}: TimeFieldProps) {
  const theme = useAppTheme();
  const [open, setOpen] = useState(false);
  // The iOS wheels send a time only when they turn, so an empty field takes the time they show when they
  // close unturned: the start, as it is then (review, Tue 8 Dec 2026). A field that holds a time keeps it.
  const turned = useRef(false);
  // Android opens its dialog again, and resets the dial, whenever the picker's value or callbacks change: both
  // stay as they were at the opening while the page renders again.
  const [startedAt, setStartedAt] = useState(pickerStart);
  const changed = useRef(onChange);
  useEffect(() => {
    changed.current = onChange;
  });
  const onPicked = useCallback((_event: unknown, picked: Date) => {
    // Android's dialog closes itself on a choice; the iOS wheels stay until the field is pressed.
    if (Platform.OS !== 'ios') setOpen(false);
    turned.current = true;
    changed.current(formatTime(picked));
  }, []);
  const onClosed = useCallback(() => setOpen(false), []);
  const press = () => {
    if (!open) {
      turned.current = false;
      setStartedAt(pickerStart);
      setOpen(true);
      return;
    }
    setOpen(false);
    if (Platform.OS === 'ios' && value === null && !turned.current)
      onChange(formatTime(pickerStart));
  };
  return (
    <View>
      <TouchableRipple
        onPress={press}
        rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
        accessibilityRole="button"
        accessibilityLabel={label}
        // Always defined: Android keeps the last value it was given when the prop turns undefined, so an
        // emptied field (M16's swap) would still read its old time.
        accessibilityValue={{ text: value ?? '' }}
        accessibilityHint={error}
        style={{ minHeight: theme.size.touchMin, minWidth: theme.size.touchMin }}
        testID={testID}
      >
        <View pointerEvents="none">
          <AppTextField
            label={label}
            value={value ?? ''}
            onChangeText={ignore}
            readOnly
            endIcon="time"
            error={error}
            testID={`${testID}-face`}
          />
        </View>
      </TouchableRipple>
      {open ? (
        <DateTimePicker
          mode="time"
          // 24 hours (07 §5.2): Android reads is24Hour; the iOS wheels read only the locale (ADR 0012).
          is24Hour
          locale={Platform.OS === 'ios' ? 'en-GB' : undefined}
          timeZoneName="Asia/Beirut"
          display={Platform.OS === 'ios' ? 'spinner' : 'default'}
          // The iOS wheels follow the start: they take it at closing.
          value={Platform.OS === 'ios' ? pickerStart : startedAt}
          onValueChange={onPicked}
          onDismiss={onClosed}
          testID={`${testID}-picker`}
        />
      ) : null}
    </View>
  );
}
