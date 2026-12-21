// The words for an account state and a sanction step (design 06 §9.3). The values are the server's text, so one this
// build has no label for reads as the group's generic label and never as the raw value.
import type { TFunction } from 'i18next';

export function statusLabel(t: TFunction, status: string): string {
  return t(`console.sanctions.status.${status}`, {
    defaultValue: t('console.sanctions.status.unknown'),
  });
}

export function stepLabel(t: TFunction, step: string): string {
  return t(`console.sanctions.step.${step}`, { defaultValue: t('console.sanctions.step.unknown') });
}
