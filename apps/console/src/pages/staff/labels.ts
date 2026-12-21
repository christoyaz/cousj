// The words for a staff role (design 06 §9.6). The value is the server's text, so a role this build has no label for
// reads as the generic label and never as the raw value.
import type { TFunction } from 'i18next';

export function roleLabel(t: TFunction, role: string): string {
  return t(`console.staff.role.${role}`, { defaultValue: t('console.staff.role.unknown') });
}
