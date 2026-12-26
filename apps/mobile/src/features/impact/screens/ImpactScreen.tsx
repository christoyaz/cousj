// M15b "Your impact" (05 M15b, S0-130; 04 §8.1, §8.2): the member's own figures, each said to be an estimate and
// read as one text, "Not available yet" when there is none (never zeros), money only when there is a figure; the
// optional question about the trip without CoUSJ, changed here; and "How is this calculated?", which opens the
// factors and their sources in place. When the server gives totals, two of them for all of USJ this semester. A pure screen
// fed by props. The factors in the text are the server's of today (B72-1): they change with B69-B71.
import type { CommuteCounterfactual, MyImpact, ReadError } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { tk } from '@cousj/i18n';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { errorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import {
  AppButton,
  AppText,
  Divider,
  ErrorState,
  RadioRow,
  Skeleton,
  useAnnounce,
} from '../../../ui';
import { co2Amount, kmAmount, litresAmount, usdAmount } from '../format';
import type { ImpactState } from '../queries';

/** The reference errors.unknown shows: this screen's id (05 §4.4). */
const REF = 'M15b';

const ANSWERS = [
  ['drive_alone', tk('impact.answer.driveAlone')],
  ['dropped_off', tk('impact.answer.droppedOff')],
  ['bus_taxi_service', tk('impact.answer.busService')],
  ['walk_other', tk('impact.answer.walkOther')],
  ['not_answered', tk('impact.answer.notAnswered')],
] as const satisfies readonly (readonly [CommuteCounterfactual, string])[];

const CO2 = { kg: tk('impact.co2.kg'), t: tk('impact.co2.t') } as const;

export interface ImpactScreenProps {
  state: ImpactState;
  saving: boolean;
  saveError: Pick<ReadError, 'code'> | null;
  onAnswer: (value: CommuteCounterfactual) => void;
  onRetry: () => void;
  /** Get help under the error: opens the help screen (M67). */
  onHelp: () => void;
}

function Figures({ mine }: { mine: MyImpact }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const co2 = co2Amount(mine.co2G);
  const figures: [string, string][] = [
    [t('impact.rides'), String(mine.rides)],
    [t('impact.distance'), t('impact.distance.value', { value: kmAmount(mine.onBoardM) })],
    [t('impact.co2'), t(CO2[co2.unit], { value: co2.value })],
    [t('impact.fuel'), t('impact.fuel.value', { value: litresAmount(mine.litresMl) })],
  ];
  if (mine.moneyMinor !== null) {
    figures.push([
      t('impact.money'),
      t('impact.money.value', { value: usdAmount(mine.moneyMinor) }),
    ]);
  }
  return (
    <View>
      {figures.map(([label, value]) => (
        <View
          key={label}
          accessible
          accessibilityLabel={t('impact.figure.a11y', { label, value })}
          style={{
            paddingVertical: theme.space['2'],
            paddingHorizontal: tokens.layout.gutter,
          }}
        >
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {label}
          </AppText>
          <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
            {value}
          </AppText>
        </View>
      ))}
      <AppText
        role="secondary"
        style={{
          color: theme.colors.onSurfaceVariant,
          paddingHorizontal: tokens.layout.gutter,
          paddingVertical: theme.space['2'],
        }}
      >
        {t('impact.estimates')}
      </AppText>
    </View>
  );
}

/** USJ's totals of the semester: two figures, told apart from the member's own when read aloud. */
function Community({ totals, estimates }: { totals: MyImpact; estimates: boolean }) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const co2 = co2Amount(totals.co2G);
  const title = t('impact.usj.title');
  const line = {
    color: theme.colors.onSurfaceVariant,
    paddingHorizontal: tokens.layout.gutter,
  };
  const figures: [string, string][] = [
    [t('impact.distance'), t('impact.distance.value', { value: kmAmount(totals.onBoardM) })],
    [t('impact.co2'), t(CO2[co2.unit], { value: co2.value })],
  ];
  return (
    <View>
      <AppText
        role="sectionTitle"
        accessibilityRole="header"
        style={{ color: theme.colors.onSurface, paddingHorizontal: tokens.layout.gutter }}
      >
        {title}
      </AppText>
      {figures.map(([label, value]) => (
        <View
          key={label}
          accessible
          accessibilityLabel={t('impact.usj.figure.a11y', { title, label, value })}
          style={{ paddingVertical: theme.space['2'], paddingHorizontal: tokens.layout.gutter }}
        >
          <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
            {label}
          </AppText>
          <AppText role="cardTitle" style={{ color: theme.colors.onSurface }}>
            {value}
          </AppText>
        </View>
      ))}
      {estimates ? (
        <AppText role="secondary" style={line}>
          {t('impact.estimates')}
        </AppText>
      ) : null}
    </View>
  );
}

export function ImpactScreen({
  state,
  saving,
  saveError,
  onAnswer,
  onRetry,
  onHelp,
}: ImpactScreenProps) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [explained, setExplained] = useState(false);
  const failure = saveError === null ? null : errorText({ code: saveError.code }, REF);
  // iOS has no live regions: a failed save is announced (07 §9.2).
  useAnnounce(failure === null ? null : t(failure.key, failure.params));
  const page = {
    flexGrow: 1,
    padding: tokens.layout.gutter,
    backgroundColor: theme.colors.surface,
  };
  if (state.status === 'loading') {
    return (
      <View testID="impact" style={page}>
        <Skeleton screen={t('profile.row.impact')} rows={4} />
      </View>
    );
  }
  if (state.status === 'error') {
    return (
      <View testID="impact" style={page}>
        <ErrorState
          text={t('impact.error')}
          onRetry={onRetry}
          onHelp={onHelp}
          retrying={state.retrying}
        />
      </View>
    );
  }
  const text = { color: theme.colors.onSurface, paddingHorizontal: tokens.layout.gutter };
  const chosen = state.counterfactual;
  return (
    <ScrollView
      testID="impact"
      style={{ backgroundColor: theme.colors.surface }}
      contentContainerStyle={{ paddingVertical: theme.space['2'], gap: theme.space['3'] }}
    >
      {state.mine === null ? (
        <AppText role="body" style={text}>
          {t('impact.unavailable')}
        </AppText>
      ) : (
        <Figures mine={state.mine} />
      )}
      {state.community === null ? null : (
        <>
          <Divider />
          {/* The line under the member's own figures already says it. */}
          <Community totals={state.community} estimates={state.mine === null} />
        </>
      )}
      <Divider />
      <View>
        <AppText role="sectionTitle" accessibilityRole="header" style={text}>
          {t('impact.question')}
        </AppText>
        <AppText role="secondary" style={[text, { color: theme.colors.onSurfaceVariant }]}>
          {t('impact.question.hint')}
        </AppText>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('impact.question')}>
          {ANSWERS.map(([value, label]) => (
            <RadioRow
              key={value}
              label={t(label)}
              checked={chosen === value}
              disabled={saving}
              onPress={() => {
                // After a failed save the server may hold another answer than the one shown.
                if (chosen !== value || saveError !== null) onAnswer(value);
              }}
              testID={`impact-answer-${value}`}
            />
          ))}
        </View>
        {failure === null ? null : (
          <AppText
            role="secondary"
            accessibilityLiveRegion="polite"
            style={[text, { color: theme.colors.error }]}
          >
            {t(failure.key, failure.params)}
          </AppText>
        )}
      </View>
      <Divider />
      <View style={{ alignItems: 'flex-start', paddingHorizontal: theme.space['2'] }}>
        <AppButton
          label={t('impact.how')}
          variant="tertiary"
          expanded={explained}
          onPress={() => setExplained((open) => !open)}
          testID="impact-how"
        />
      </View>
      {explained ? (
        <View style={{ gap: theme.space['2'] }}>
          {[
            t('impact.how.rides'),
            t('impact.how.distance'),
            t('impact.how.fuel'),
            t('impact.how.answer'),
            t('impact.how.co2'),
            ...(state.mine !== null && state.mine.moneyMinor !== null
              ? [t('impact.how.money')]
              : []),
            ...(state.community !== null ? [t('impact.how.usj')] : []),
          ].map((line) => (
            <AppText key={line} role="secondary" style={text}>
              {line}
            </AppText>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}
