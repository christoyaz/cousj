// AppTextField (07 §5.2, S0-68 "E1 Outlined"; 05 §4.6's TextField): Paper's outlined TextInput with
// HelperText. Paper draws the 1 dp `outline` edge, the 2 dp `primary` edge while focused (and the `error`
// one on an error) and the floating label, which is always visible; the wrapper sets radius 16
// (`radius.md`) and a white fill. The helper is read as the field's hint; an error replaces it, with the
// error icon, is read as the hint instead and is announced when it appears (a polite live region on
// Android; on iOS, which has none, an announcement: 05's 4.1.3 row). With a limit, a counter
// ("40 / 200") sits under the end edge and the field refuses the characters past it. The OS text size
// grows every text with no cap (07 §3.3; Paper caps at 1.5: src/ui/OVERRIDES.md). Paper's floating label is
// always one line, so a label too long for it (a long label, large text, a narrow phone) would be cut: the
// field measures the label unseen and, when it takes more than one line, draws it above the field instead,
// where it wraps (05 §14, 1.4.4; the device run of B31). The measure is close to Paper's label, not equal,
// and errs toward the label above: its room is 8 dp narrower (the field width less 2 × 16 dp; Paper's
// InputLabel gives the field width + 8 less 2 × 16) and, on iOS, the `body` role is 17 pt against Paper's
// 16. The measure reports after the first layout, so a label that wraps can show Paper's cut label for one
// frame on mount before it moves above the field (not seen on a device). Read-only, with a glyph at its end,
// it is the face of TimeField (07 §5.2, B28), which owns the press. In a bottom sheet, on both systems, the input is the
// sheet's own, so that the sheet rises above the keyboard (B06): an edge-to-edge window does not resize.
import type { AppIconName } from '@cousj/design-tokens/icons';
import { BottomSheetTextInput, useBottomSheetInternal } from '@gorhom/bottom-sheet';
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';
import { AccessibilityInfo, Keyboard, Platform, View } from 'react-native';
import { HelperText, TextInput } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../theme/theme';
import { AppIcon } from './AppIcon';
import { AppText } from './AppText';
import { NO_CAP, hiddenFromAccessibility } from './state';

export interface AppTextFieldProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  helper?: string;
  /** Shown in place of the helper, in the error colour. */
  error?: string;
  /** The most characters the field takes; a counter shows under the end edge. */
  maxLength?: number;
  /** false: keep the limit but draw no counter (a year or a plate). */
  counter?: boolean;
  multiline?: boolean;
  /** The box is at least this tall, for a multiline field that asks for more than a line (M62's details). */
  minHeight?: number;
  /**
   * The message field's face (M42): a pill with the label as its placeholder and no floating label. The
   * label stays the field's accessible name.
   */
  pill?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Shows the value without a keyboard (TimeField). */
  readOnly?: boolean;
  /** The keyboard to open (a pickup code asks for the digits); the default one when left out. */
  keyboardType?: 'default' | 'number-pad' | 'decimal-pad';
  /**
   * A glyph at the end edge, hidden from the screen reader. While in error the red error mark takes its
   * place and the message under the field has no mark of its own (the S7-Time boards, B28).
   */
  endIcon?: AppIconName;
  testID?: string;
}

/** Paper's native input as the sheet's own: its focus gives the sheet the field to rise for. */
function renderInSheet(props: ComponentProps<typeof BottomSheetTextInput>) {
  return <BottomSheetTextInput {...props} />;
}

export function AppTextField({
  label,
  value,
  onChangeText,
  helper,
  error: given,
  maxLength,
  counter = true,
  multiline = false,
  minHeight,
  pill = false,
  onFocus,
  onBlur,
  readOnly = false,
  keyboardType = 'default',
  endIcon,
  testID = 'app-text-field',
}: AppTextFieldProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  // `true`: null outside a sheet instead of a throw
  const sheet = useBottomSheetInternal(true);
  const sheetInput = sheet !== null;
  // An empty error, or one of only white space, is no error: the helper stays and nothing turns red or is
  // announced (the retro review of #81 and round 1 of the retro lane, B01b).
  const error = given?.trim() === '' ? undefined : given;
  const hint = error ?? helper;
  const counted = { count: value.length, max: maxLength };
  const [labelWraps, setLabelWraps] = useState(false);
  // A field removed while focused (the pickup code, once used; a sheet's note, once sent) would leave the keyboard
  // up. A layout cleanup, never a passive one: React Native unregisters the input before it blurs it, and by the
  // passive phase the native view's removal is queued, so a dismiss there does nothing on Android.
  const focused = useRef(false);
  useLayoutEffect(() => {
    if (!sheetInput) return undefined;
    return () => {
      if (focused.current) Keyboard.dismiss();
    };
  }, [sheetInput]);
  useEffect(() => {
    if (error !== undefined && Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibilityWithOptions(error, { queue: true });
    }
  }, [error]);
  return (
    <View testID={testID}>
      {pill ? null : (
        // Unseen: the label in the `body` role, 16 dp in from each side (stricter than Paper's room).
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            start: 0,
            end: 0,
            opacity: 0,
            paddingHorizontal: theme.space['4'],
          }}
          {...hiddenFromAccessibility}
        >
          <AppText
            role="body"
            maxFontSizeMultiplier={NO_CAP}
            onTextLayout={(event) => {
              setLabelWraps(event.nativeEvent.lines.length > 1);
            }}
            testID={`${testID}-label-measure`}
          >
            {label}
          </AppText>
        </View>
      )}
      {labelWraps && !pill ? (
        // The field keeps the label as its name, so this one is not read a second time.
        <AppText
          role="caption"
          maxFontSizeMultiplier={NO_CAP}
          style={{
            color: error === undefined ? theme.colors.onSurfaceVariant : theme.colors.error,
            marginBottom: theme.space['1'],
          }}
          {...hiddenFromAccessibility}
          testID={`${testID}-label`}
        >
          {label}
        </AppText>
      ) : null}
      <TextInput
        mode="outlined"
        label={labelWraps || pill ? undefined : label}
        placeholder={pill ? label : undefined}
        value={value}
        onChangeText={(text) =>
          onChangeText(maxLength === undefined ? text : text.slice(0, maxLength))
        }
        maxLength={maxLength}
        multiline={multiline}
        editable={!readOnly}
        keyboardType={keyboardType}
        {...(sheetInput ? { render: renderInSheet } : {})}
        right={
          endIcon === undefined ? undefined : (
            <TextInput.Icon
              icon={() =>
                error === undefined ? (
                  <AppIcon name={endIcon} testID={`${testID}-end-icon`} />
                ) : (
                  <AppIcon name="status.error" color="error" testID={`${testID}-end-icon`} />
                )
              }
              {...hiddenFromAccessibility}
            />
          )
        }
        error={error !== undefined}
        onFocus={() => {
          focused.current = true;
          onFocus?.();
        }}
        onBlur={() => {
          focused.current = false;
          onBlur?.();
        }}
        accessibilityLabel={label}
        accessibilityHint={hint}
        maxFontSizeMultiplier={NO_CAP}
        outlineStyle={{
          borderRadius: pill ? theme.space['6'] : theme.radius.md,
        }}
        style={{
          backgroundColor: theme.colors.surface,
          ...(minHeight === undefined ? {} : { minHeight }),
        }}
        // Without a label Paper leaves no room above and below the words, and its box is 56 dp: the pill
        // is drawn dense, at 48 dp, with its own padding (M42).
        dense={pill}
        contentStyle={
          pill
            ? {
                minHeight: theme.size.touchMin,
                paddingTop: theme.space['3'],
                paddingBottom: theme.space['3'],
              }
            : { minHeight: theme.size.touchMin }
        }
        testID={`${testID}-input`}
      />
      {hint === undefined && (maxLength === undefined || !counter) ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space['1'] }}>
          {error !== undefined && endIcon !== undefined ? (
            <HelperText
              type="error"
              visible
              accessibilityLiveRegion="polite"
              maxFontSizeMultiplier={NO_CAP}
              style={{ flexShrink: 1 }}
            >
              {error}
            </HelperText>
          ) : error !== undefined ? (
            <View
              testID={`${testID}-error-icon`}
              style={{ flexDirection: 'row', flexShrink: 1, alignItems: 'center' }}
            >
              <AppIcon name="status.error" size="sm" color="error" />
              <HelperText
                type="error"
                visible
                accessibilityLiveRegion="polite"
                maxFontSizeMultiplier={NO_CAP}
                style={{ flexShrink: 1 }}
              >
                {error}
              </HelperText>
            </View>
          ) : helper !== undefined ? (
            <HelperText
              type="info"
              visible
              maxFontSizeMultiplier={NO_CAP}
              style={{ flexShrink: 1 }}
            >
              {helper}
            </HelperText>
          ) : null}
          {maxLength === undefined || !counter ? null : (
            <AppText
              role="caption"
              accessibilityLabel={t('common.field.counter.a11y', counted)}
              style={{
                marginStart: 'auto',
                paddingTop: theme.space['1'],
                color: theme.colors.onSurfaceVariant,
              }}
            >
              {t('common.field.counter', counted)}
            </AppText>
          )}
        </View>
      )}
    </View>
  );
}
