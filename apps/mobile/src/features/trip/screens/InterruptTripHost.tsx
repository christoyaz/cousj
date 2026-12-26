// The driver's "Interrupt trip" (03 TR-7; 05 M36): the sheet and its write, beside the trip day. `onDone` runs once the
// server has taken the interruption (the day reads the trip again and shows it over); a refusal stays in the sheet.
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorText, type ErrorText } from '../../../lib/errors';
import { useInterruptTrip } from '../useInterruptTrip';
import type { InterruptReason } from '../interrupt-trip';
import { InterruptSheet } from './InterruptSheet';

const REF = 'M36';

export interface InterruptTripHostProps {
  tripId: string;
  visible: boolean;
  onClose: () => void;
  onDone: (reason: InterruptReason) => void;
}

export function InterruptTripHost({ tripId, visible, onClose, onDone }: InterruptTripHostProps) {
  const { t } = useTranslation();
  const { submitting, interrupt } = useInterruptTrip(tripId);
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setRefusal(null);
  }
  const send = useCallback(
    async (input: { reason: InterruptReason; note: string }) => {
      setRefusal(null);
      const result = await interrupt(input);
      if (result === null) return;
      if (result.ok) onDone(input.reason);
      else setRefusal(errorText(result.error, REF));
    },
    [interrupt, onDone],
  );
  return (
    <InterruptSheet
      visible={visible}
      submitting={submitting}
      error={refusal === null ? undefined : t(refusal.key, refusal.params)}
      onConfirm={(input) => void send(input)}
      onKeep={onClose}
    />
  );
}
