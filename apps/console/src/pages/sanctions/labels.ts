// The words for an account state and a sanction step (design 06 §9.3). The values are the server's text, so one this
// build has no label for reads as the group's generic label and never as the raw value.
import { SANCTION_REASON_CODES, type SanctionReasonCode } from '@cousj/api-client';
import type { TFunction } from 'i18next';

export function statusLabel(t: TFunction, status: string): string {
  return t(`console.sanctions.status.${status}`, {
    defaultValue: t('console.sanctions.status.unknown'),
  });
}

export function stepLabel(t: TFunction, step: string): string {
  return t(`console.sanctions.step.${step}`, { defaultValue: t('console.sanctions.step.unknown') });
}

function categoryLabels(t: TFunction): Record<SanctionReasonCode, string> {
  return {
    unsafe_driving: t('console.sanctions.category.unsafeDriving'),
    harassment: t('console.sanctions.category.harassment'),
    false_information: t('console.sanctions.category.falseInformation'),
    repeated_no_shows: t('console.sanctions.category.noShows'),
    other: t('console.sanctions.category.other'),
  };
}

/** The words for a stored category; null for none, and for a code this build has no words for. */
export function categoryName(t: TFunction, code: string | null): string | null {
  const labels: Partial<Record<string, string>> = categoryLabels(t);
  return code !== null && Object.hasOwn(labels, code) ? (labels[code] ?? null) : null;
}

/** The category picker of a suspension or a ban: what the member is shown (S0-82); nothing is picked beforehand. */
export function categoryChoice(t: TFunction) {
  const labels = categoryLabels(t);
  return {
    legend: t('console.sanctions.category.legend'),
    options: SANCTION_REASON_CODES.map((value) => ({ value, label: labels[value] })),
  };
}
