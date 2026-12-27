// M65's route (05 §3.2 `(app)/settings/notifications`; B93): what the route file re-exports.
import { useRouter } from 'expo-router';
import { useNotificationPreferences } from '../queries';
import { NotificationPreferencesScreen } from './NotificationPreferencesScreen';

export function NotificationPreferencesRoute() {
  const router = useRouter();
  const { query, saving, saveFailed, reload, save } = useNotificationPreferences();
  return (
    <NotificationPreferencesScreen
      query={query}
      saving={saving}
      saveFailed={saveFailed}
      onChange={save}
      onRetry={reload}
      onHelp={() => router.push('/help')}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
    />
  );
}
