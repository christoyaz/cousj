// M19's short sheet (05 M19, S0-102, S0-160; Q1): the suggestion, a lower amount of the driver's own, Free and Done.
// "How is this calculated?" swaps the sheet to M57's receipt of the server's suggestion, and back.
import type { PriceChoice, SeatPreview } from '@cousj/api-client';
import { tokens } from '@cousj/design-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppTheme } from '../../../theme/theme';
import { AppButton, AppText, AppTextField, ModalSheet } from '../../../ui';
import { SheetTitle } from '../../../ui/SheetTitle';
import { PriceReceipt, usd } from '../../cost-share';
import type { CarOnM19 } from '../../vehicles';
import { canLower, parseAmount } from '../price-choice';

export interface PriceSheetProps {
  visible: boolean;
  /** The server's amount for one passenger, in US cents. */
  suggestedMinor: number;
  price: PriceChoice | null;
  /** The server's preview the sheet was opened on, with its working when it sent one. */
  share: SeatPreview;
  car: CarOnM19 | null;
  onChoose: (price: PriceChoice | null) => void;
  onDismiss: () => void;
}

export function PriceSheet({ visible, onDismiss, ...body }: PriceSheetProps) {
  return (
    <ModalSheet visible={visible} onDismiss={onDismiss} testID="publish-price-sheet">
      {visible ? <PriceSheetBody {...body} /> : null}
    </ModalSheet>
  );
}

function PriceSheetBody({
  suggestedMinor,
  price,
  share,
  car,
  onChoose,
}: Omit<PriceSheetProps, 'visible' | 'onDismiss'>) {
  const theme = useAppTheme();
  const { t } = useTranslation();
  const [text, setText] = useState(price?.mode === 'lowered' ? usd(price.capMinor) : '');
  const [refused, setRefused] = useState(false);
  const [how, setHow] = useState(false);
  const amount = usd(suggestedMinor);
  const done = () => {
    // An empty field keeps a free ride free, and otherwise means the suggestion.
    if (text.trim() === '') return onChoose(price?.mode === 'free' ? price : null);
    const minor = parseAmount(text, suggestedMinor);
    if (minor === null) return setRefused(true);
    return onChoose(minor < suggestedMinor ? { mode: 'lowered', capMinor: minor } : null);
  };
  const { working } = share;
  if (how && working !== undefined) {
    return (
      <View style={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}>
        <SheetTitle title={t('costShare.how.title')} />
        <PriceReceipt
          price={{
            ...share,
            tripId: '',
            lockedMinor: null,
            finalMinor: null,
            passengers: share.passengers ?? 1,
            driverMode: 'auto',
            unavailable: null,
            working,
            car:
              car === null
                ? null
                : { make: car.make, model: car.model, year: car.modelYear, source: '' },
            // The preview names no source for the fuel price, so none is claimed.
            fuel: null,
          }}
        />
        <AppButton variant="tertiary" label={t('common.back')} onPress={() => setHow(false)} />
      </View>
    );
  }
  return (
    <View style={{ paddingHorizontal: tokens.layout.gutter, gap: theme.space['3'] }}>
      <SheetTitle title={t('costShare.perSeat')} />
      <AppText role="secondary" style={{ color: theme.colors.onSurfaceVariant }}>
        {t('costShare.sheet.suggested', { amount })}
      </AppText>
      {canLower(suggestedMinor) ? (
        <AppTextField
          label={t('costShare.sheet.field', { amount })}
          value={text}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setText(next);
            setRefused(false);
          }}
          {...(refused ? { error: t('costShare.sheet.range', { amount }) } : {})}
          testID="publish-price-field"
        />
      ) : null}
      {working === undefined ? null : (
        <AppButton
          variant="tertiary"
          label={t('costShare.how.title')}
          onPress={() => setHow(true)}
        />
      )}
      <AppButton
        variant="secondary"
        label={price?.mode === 'free' ? t('costShare.sheet.shareAgain') : t('costShare.free')}
        onPress={() => onChoose(price?.mode === 'free' ? null : { mode: 'free' })}
      />
      <AppButton label={t('common.done')} onPress={done} />
    </View>
  );
}
