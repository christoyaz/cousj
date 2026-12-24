// C10 App settings (design 06 §9.10): the public app config, support contact, feature flags, timing profile and the
// other keys outside the rules groups. Admin only: a moderator is told so and nothing is read.
import { useTranslation } from 'react-i18next';
import { RULES_GROUPS } from './groups';
import { ReferenceData } from './ReferenceData';
import { SettingsView } from './SettingsView';

export function SettingsPage() {
  const { t } = useTranslation();
  return (
    <div className="grid gap-10">
      <SettingsView
        title={t('console.settings.title')}
        includes={(group) => !RULES_GROUPS.includes(group)}
        adminOnly
      />
      <ReferenceData />
    </div>
  );
}
