// C09 Rules (design 06 §9.9): the cancellation, no-show, late-arrival and contest thresholds, and the request and
// matching limits. Admins edit them; a moderator reads them (useful when explaining a decision).
import { useTranslation } from 'react-i18next';
import { RULES_GROUPS } from './groups';
import { SettingsView } from './SettingsView';

export function RulesPage() {
  const { t } = useTranslation();
  return (
    <SettingsView
      title={t('console.rules.title')}
      includes={(group) => RULES_GROUPS.includes(group)}
    />
  );
}
