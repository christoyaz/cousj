// The environment badge next to the product name (design 06 §8.1): LOCAL, STAGING, nothing in production.
// Text always, so the environment is never told by colour alone (09 DoD X2).
import { useTranslation } from 'react-i18next';
import type { AppEnv } from '../config';

export function EnvBadge({ appEnv }: { appEnv: AppEnv }) {
  const { t } = useTranslation();
  if (appEnv === 'production') return null;
  return (
    <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-foreground">
      {appEnv === 'staging' ? t('console.shell.env.staging') : t('console.shell.env.local')}
    </span>
  );
}
