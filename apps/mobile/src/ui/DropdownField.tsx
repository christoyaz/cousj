// DropdownField (05 M44 and M06b, S0-141; the boards' outlined field with its label on the edge): one choice
// from a list. The field is a button named by its label and what it holds; it opens a sheet of radios, one per
// option, with Close beside the title (WCAG 2.5.7). Choosing closes the sheet; the checked one is not chosen again. The rows
// are `<testID>-<value>`, the field `<testID>-field`.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { TouchableRipple } from 'react-native-paper';
import { useAppTheme } from '../theme/theme';
import { AppButton } from './AppButton';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { withAlpha } from './colour';
import { ModalSheet } from './ModalSheet';
import { RadioRow } from './RadioRow';
import { SheetTitle } from './SheetTitle';
import { DISABLED, RIPPLE, hiddenFromAccessibility } from './state';

export interface DropdownFieldProps {
  /** Already translated, as `placeholder` and the option labels are. */
  label: string;
  /** Shown while nothing is chosen. */
  placeholder: string;
  options: readonly { value: string; label: string }[];
  selected: string | null;
  onSelect: (value: string) => void;
  disabled?: boolean;
  testID: string;
}

export function DropdownField({
  label,
  placeholder,
  options,
  selected,
  onSelect,
  disabled = false,
  testID,
}: DropdownFieldProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const chosen = options.find((option) => option.value === selected);
  const close = () => setOpen(false);
  // The label is centred on the field's top edge: half of its line stands above it, at any text size.
  const { fontScale } = useWindowDimensions();
  const half = Math.max(theme.space['2'], theme.space['2'] * fontScale);
  // One name of the visible label and what the field holds (WCAG 2.5.3), as ListRow joins its title and line.
  const name = `${label}, ${chosen?.label ?? placeholder}`;
  return (
    // The space above keeps the label's upper half inside this box.
    <View testID={`${testID}-box`} style={{ paddingTop: half }}>
      <TouchableRipple
        onPress={() => setOpen(true)}
        disabled={disabled}
        rippleColor={withAlpha(theme.colors.onSurface, RIPPLE)}
        borderless
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityHint={t('common.opensList')}
        accessibilityState={{ disabled, expanded: open }}
        testID={`${testID}-field`}
        style={{
          minHeight: theme.size.touchMin + theme.space['2'],
          minWidth: theme.size.touchMin,
          justifyContent: 'center',
          borderWidth: 1,
          borderColor: theme.colors.outline,
          borderRadius: theme.radius.sm,
          paddingHorizontal: theme.space['4'],
          paddingBottom: theme.space['2'],
          // The label's lower half reaches this far into the field.
          paddingTop: half,
        }}
      >
        <View
          collapsable={false}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.space['2'],
            opacity: disabled ? DISABLED : 1,
          }}
        >
          <AppText
            role="body"
            style={{
              flex: 1,
              color: chosen === undefined ? theme.colors.onSurfaceVariant : theme.colors.onSurface,
            }}
          >
            {chosen?.label ?? placeholder}
          </AppText>
          <AppIcon name="field.dropdown" />
        </View>
      </TouchableRipple>
      <View
        pointerEvents="none"
        {...hiddenFromAccessibility}
        style={{
          position: 'absolute',
          top: 0,
          start: theme.space['3'],
          paddingHorizontal: theme.space['1'],
          backgroundColor: theme.colors.surface,
        }}
      >
        <AppText role="caption" style={{ color: theme.colors.onSurfaceVariant }}>
          {label}
        </AppText>
      </View>
      <ModalSheet visible={open} onDismiss={close} testID={`${testID}-sheet`}>
        {/* Close stands with the title: a long list would push it off the sheet. */}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingEnd: theme.space['2'] }}>
          <SheetTitle title={label} style={{ flex: 1, paddingHorizontal: theme.space['4'] }} />
          <AppButton variant="text" label={t('common.close')} onPress={close} />
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel={label} testID={`${testID}-group`}>
          {options.map((option) => (
            <RadioRow
              key={option.value}
              label={option.label}
              checked={option.value === selected}
              onPress={() => {
                if (option.value !== selected) onSelect(option.value);
                close();
              }}
              testID={`${testID}-${option.value}`}
            />
          ))}
        </View>
      </ModalSheet>
    </View>
  );
}
