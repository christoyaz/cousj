// DateChips (07 §5.2: a row of chips, "Today", "Tomorrow", then the weekday and the date up to the 7-day
// horizon; 05 M16, S0-101: one date, no "Day" caption): one radio group of ToggleChips in a row that scrolls
// sideways, the chosen day checked. The labels are the screen's (i18n and 07 §8.4's date format).
import { tokens } from '@cousj/design-tokens';
import { ScrollView, View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { ToggleChip } from './ToggleChip';

export interface DateChipsProps {
  options: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  testID?: string;
}

export function DateChips({ options, value, onChange, testID = 'date-chips' }: DateChipsProps) {
  const theme = useAppTheme();
  // A touch never reaches past its parent's bounds and the ScrollView clips: room above and below the
  // 32 dp chips (ToggleChip's height) for their slop, so each target stays 48 dp.
  const slop = (theme.size.touchMin - theme.space['7']) / 2;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // The room for the slop takes no height, and the strip runs on to the screen's edge (the M16 board).
      style={{ marginVertical: -slop, marginEnd: -tokens.layout.gutter }}
      contentContainerStyle={{ paddingVertical: slop, paddingEnd: tokens.layout.gutter }}
      testID={testID}
    >
      <View
        accessibilityRole="radiogroup"
        testID={`${testID}-group`}
        style={{ flexDirection: 'row', gap: theme.space['2'] }}
      >
        {options.map((option) => (
          <ToggleChip
            key={option.value}
            kind="radio"
            label={option.label}
            checked={option.value === value}
            onChange={() => onChange(option.value)}
            testID={`${testID}.${option.value}`}
          />
        ))}
      </View>
    </ScrollView>
  );
}
