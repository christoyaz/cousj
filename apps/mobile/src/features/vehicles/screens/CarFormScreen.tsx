// M47, Car form (05 M47; review-log X1-1, X1-3 to X1-6): the model from the list, or one of the eight categories
// (never a consumption typed by hand), the year, the colour by name, the plate, the default switch, Save, and
// Remove with a confirm on an existing car. A pure screen: the caller searches, saves and removes.
import {
  VEHICLE_CATEGORIES,
  VEHICLE_COLOURS,
  type Vehicle,
  type VehicleCategory,
  type VehicleColour,
  type VehicleModelOption,
} from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import {
  ActionBar,
  AppButton,
  AppText,
  AppTextField,
  ConfirmSheet,
  ListRow,
  SwitchRow,
  ToggleChip,
  useAnnounce,
} from '../../../ui';
import { carName, cleanPlate, formatPlate } from '../car';
import { CATEGORY_KEYS, COLOUR_KEYS } from '../keys';

export interface CarValues {
  id: string | null;
  modelId: number | null;
  fallbackCategory: VehicleCategory | null;
  modelYear: number;
  colour: VehicleColour;
  plate: string;
  isDefault: boolean;
}

export interface CarFormScreenProps {
  /** The car being edited; null for a new one. */
  car: Vehicle | null;
  results: readonly VehicleModelOption[];
  searching: boolean;
  /** The last search got no answer: never read as "no model". */
  searchFailed?: boolean;
  saving: boolean;
  /** The last refusal, already translated. */
  error: string | null;
  /** The server refused the year (a car being edited, whose model's years the list does not give). */
  yearRefused?: boolean;
  /** The year or the model was changed: what the server said of the old one no longer holds. */
  onEdit?: () => void;
  /** Called as the member types; an empty query clears the results. */
  onSearch: (query: string, year: number | null) => void;
  onSave: (values: CarValues) => void;
  /** Absent for a new car. */
  onDelete?: (() => void) | undefined;
  /** The remove sheet opened or closed: the caller hides what it draws around the form. */
  onAsking?: (asking: boolean) => void;
}

type Choice =
  | { kind: 'model'; id: number; name: string; years?: { from: number; to: number } }
  | { kind: 'category'; category: VehicleCategory | null }
  | { kind: 'none' };

/** A four-digit year the server's table can hold (02 §6.11.1), else null. */
function yearOf(text: string): number | null {
  const year = /^\d{4}$/u.test(text) ? Number(text) : null;
  return year !== null && year >= 2000 && year <= 2030 ? year : null;
}

export function CarFormScreen({
  car,
  results,
  searching,
  searchFailed = false,
  saving,
  error,
  yearRefused = false,
  onSearch,
  onEdit,
  onSave,
  onDelete,
  onAsking,
}: CarFormScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [choice, keepChoice] = useState<Choice>(
    car === null
      ? { kind: 'none' }
      : {
          kind: 'model',
          id: car.vehicleModelId,
          name: carName(car, t(CATEGORY_KEYS[car.category])),
        },
  );
  const [query, setQuery] = useState('');
  const [yearText, setYearText] = useState(car === null ? '' : String(car.modelYear));
  const setChoice = (next: Choice) => {
    keepChoice(next);
    onEdit?.();
  };
  const [colour, setColour] = useState<VehicleColour | null>(car?.colour ?? null);
  const [plateText, setPlateText] = useState(car?.plate == null ? '' : formatPlate(car.plate));
  const [isDefault, setDefault] = useState(car?.isDefault ?? false);
  const [asking, keepAsking] = useState(false);
  const setAsking = (next: boolean) => {
    keepAsking(next);
    onAsking?.(next);
  };
  useAnnounce(error);
  // A search's outcome is said as it changes (05 §14; 07 §9.1).
  const none = query.trim().length >= 2 && !searching && !searchFailed && results.length === 0;
  let outcome: string | null = null;
  if (choice.kind === 'none' && searchFailed) outcome = t('vehicles.form.searchFailed');
  else if (choice.kind === 'none' && none) outcome = t('vehicles.form.noModel');
  useAnnounce(outcome);

  const year = yearOf(yearText);
  const plate = cleanPlate(plateText);
  const modelId = choice.kind === 'model' ? choice.id : null;
  const category = choice.kind === 'category' ? choice.category : null;
  const years = choice.kind === 'model' ? choice.years : undefined;
  const outside = year !== null && years !== undefined && (year < years.from || year > years.to);
  const complete =
    (modelId !== null || category !== null) &&
    year !== null &&
    !outside &&
    colour !== null &&
    plate !== null;
  // What is wrong with the year, if anything, said under its field.
  let yearError: string | undefined;
  if (yearText.length === 4 && year === null) yearError = t('vehicles.form.year.error');
  else if (outside && years !== undefined) {
    yearError = t('vehicles.form.year.outside', {
      from: String(years.from),
      to: String(years.to),
    });
  } else if (yearRefused) yearError = t('vehicles.form.year.model');

  const search = (text: string, at: string) => {
    const wanted = text.trim();
    onSearch(wanted.length < 2 ? '' : wanted, yearOf(at));
  };
  const save = () => {
    if (year === null || colour === null || plate === null) return;
    onSave({
      id: car?.id ?? null,
      modelId,
      fallbackCategory: category,
      modelYear: year,
      colour,
      plate,
      isDefault,
    });
  };
  const caption = (text: string) => (
    <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
      {text}
    </AppText>
  );
  // 8 dp around and 16 dp between rows: each 32 dp chip has its 48 dp of touch.
  const chips = {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: theme.space['2'],
    rowGap: theme.space['4'],
  } as const;

  return (
    <View testID="car-form" style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      {/* While the sheet asks, the form behind it is not read (ConfirmSheet leaves that to its screen). */}
      <View
        testID="car-form.body"
        style={{ flex: 1 }}
        accessibilityElementsHidden={asking}
        importantForAccessibility={asking ? 'no-hide-descendants' : 'auto'}
      >
        {/* Keyed by step: React would else keep the list's scroll position for the shorter form. */}
        <ScrollView
          key={choice.kind === 'none' ? 'search' : 'form'}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: tokens.layout.gutter, gap: theme.space['4'] }}
        >
          {choice.kind === 'model' ? (
            <View style={{ gap: theme.space['2'] }}>
              {caption(t('vehicles.form.model'))}
              <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
                {choice.name}
              </AppText>
              <AppButton
                variant="tertiary"
                label={t('vehicles.form.change')}
                disabled={saving}
                onPress={() => {
                  setChoice({ kind: 'none' });
                  // The year may have changed since the list on screen was read.
                  search(query, yearText);
                }}
              />
            </View>
          ) : null}
          {choice.kind === 'none' ? (
            <View style={{ gap: theme.space['2'] }}>
              <AppTextField
                label={t('vehicles.form.model')}
                value={query}
                onChangeText={(text) => {
                  setQuery(text);
                  search(text, yearText);
                }}
                maxLength={60}
                counter={false}
                readOnly={saving}
              />
              {results.map((found) => {
                const name = [carName(found), found.variant].filter(Boolean).join(' ');
                return (
                  <ListRow
                    key={found.id}
                    disabled={saving}
                    title={name}
                    supporting={t('vehicles.form.years', {
                      from: String(found.yearFrom),
                      to: String(found.yearTo),
                    })}
                    onPress={() =>
                      setChoice({
                        kind: 'model',
                        id: found.id,
                        name,
                        years: { from: found.yearFrom, to: found.yearTo },
                      })
                    }
                  />
                );
              })}
              {searchFailed ? (
                <>
                  <View accessibilityLiveRegion="polite">
                    {caption(t('vehicles.form.searchFailed'))}
                  </View>
                  <AppButton
                    variant="tertiary"
                    label={t('vehicles.form.searchAgain')}
                    onPress={() => search(query, yearText)}
                  />
                </>
              ) : null}
              {none ? (
                <View accessibilityLiveRegion="polite">{caption(t('vehicles.form.noModel'))}</View>
              ) : null}
              <AppButton
                variant="tertiary"
                label={t('vehicles.form.notListed')}
                disabled={saving}
                onPress={() => setChoice({ kind: 'category', category: null })}
              />
            </View>
          ) : null}
          {choice.kind === 'category' ? (
            <View style={{ gap: theme.space['2'] }}>
              {caption(t('vehicles.form.category'))}
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel={t('vehicles.form.category')}
                style={chips}
              >
                {VEHICLE_CATEGORIES.map((item) => (
                  <ToggleChip
                    key={item}
                    kind="radio"
                    label={t(CATEGORY_KEYS[item])}
                    checked={category === item}
                    disabled={saving}
                    onChange={() => setChoice({ kind: 'category', category: item })}
                  />
                ))}
              </View>
              <AppButton
                variant="tertiary"
                label={t('vehicles.form.search')}
                disabled={saving}
                onPress={() => {
                  setChoice({ kind: 'none' });
                  search(query, yearText);
                }}
              />
            </View>
          ) : null}
          <AppTextField
            label={t('vehicles.form.year')}
            value={yearText}
            keyboardType="number-pad"
            maxLength={4}
            counter={false}
            readOnly={saving}
            onChangeText={(text) => {
              setYearText(text);
              onEdit?.();
              if (choice.kind === 'none') search(query, text);
            }}
            error={yearError}
          />
          <View style={{ gap: theme.space['2'] }}>
            {caption(t('vehicles.form.colour'))}
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t('vehicles.form.colour')}
              testID="car-form.colours"
              style={chips}
            >
              {VEHICLE_COLOURS.map((item) => (
                <ToggleChip
                  key={item}
                  kind="radio"
                  label={t(COLOUR_KEYS[item])}
                  checked={colour === item}
                  testID={item}
                  swatch={theme.colors.vehicle[item]}
                  disabled={saving}
                  onChange={() => setColour(item)}
                />
              ))}
            </View>
          </View>
          <AppTextField
            label={t('vehicles.form.plate')}
            value={plateText}
            maxLength={12}
            counter={false}
            readOnly={saving}
            onChangeText={setPlateText}
            helper={t('vehicles.form.plate.help')}
            error={plateText !== '' && plate === null ? t('vehicles.form.plate.help') : undefined}
          />
          {/* The server never unsets a default (X1-7): another car is made the default instead. */}
          <SwitchRow
            label={t('vehicles.form.default')}
            checked={isDefault}
            onChange={setDefault}
            disabled={car?.isDefault === true || saving}
            supporting={car?.isDefault === true ? t('vehicles.form.default.locked') : undefined}
          />
          {error === null ? null : (
            <AppText
              role="secondary"
              accessibilityLiveRegion="polite"
              style={{ color: theme.colors.error }}
            >
              {error}
            </AppText>
          )}
          {onDelete === undefined ? null : (
            <AppButton
              variant="tertiary"
              label={t('vehicles.remove')}
              disabled={saving}
              onPress={() => setAsking(true)}
            />
          )}
        </ScrollView>
        <ActionBar
          primary={{
            label: t('vehicles.form.save'),
            onPress: save,
            disabled: !complete,
            loading: saving,
          }}
        />
      </View>
      <ConfirmSheet
        visible={asking}
        title={t('vehicles.remove.title')}
        confirm={{
          label: t('vehicles.remove.confirm'),
          destructive: true,
          disabled: saving,
          onPress: () => {
            setAsking(false);
            onDelete?.();
          },
        }}
        cancelLabel={t('common.cancel')}
        onCancel={() => setAsking(false)}
      />
    </View>
  );
}
