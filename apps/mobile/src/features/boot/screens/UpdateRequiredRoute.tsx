// M10's route (05 §3.2 `update-required.tsx`, §3.1 "[guard: updateRequired]"; B24): what the route file
// re-exports. It reads the boot gate. Reason `version` draws Update: a production build on Android opens the
// app's Play Store page; on the iPhone, in staging and in development no store or test build link is known
// yet (the App Store id and staging's link have no setting), so Update runs the boot again (decisions log).
// Reason `maintenance` draws Try again, which runs the boot again and is busy while it runs. While a re-run
// is booting the page stays as it was, and so it does when the re-run cannot reach the server (`unreachable`):
// BootRedirect does not move away from it and M01's unreachable splash is not drawn here, so the button stays
// free and the member can try again. Any other state draws nothing, since BootRedirect moves it away.
import { useRouter } from 'expo-router';
import * as Application from 'expo-application';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform } from 'react-native';
import { getBuildInfo } from '../../../lib/buildInfo';
import { useBoot } from '../BootProvider';
import { UpdateRequiredScreen } from './UpdateRequiredScreen';
import { useEmergency } from '../../emergency';

type Reason = 'version' | 'maintenance';

/**
 * The end of the maintenance: the public config has only `app.maintenance` (no end time), so the sentence's
 * time is unknown until a setting gives it (night question; the maintenance case waits for that answer).
 */
const MAINTENANCE_END_UNKNOWN = '…';

/** The app's Play Store page in a production Android build; null where no link is known yet. */
function storeUrl(): string | null {
  if (Platform.OS !== 'android' || getBuildInfo().environment !== 'production') return null;
  const id = Application.applicationId;
  return id === null || id === '' ? null : `https://play.google.com/store/apps/details?id=${id}`;
}

export function UpdateRequiredRoute() {
  const boot = useBoot();
  const { state } = boot;
  const router = useRouter();
  const emergencyProps =
    useEmergency().status === 'on' ? { onEmergency: () => router.push('/emergency') } : {};
  // Fire and forget: the screen's handlers return nothing, and the busy state comes from the boot state.
  const retry = () => {
    void boot.retry();
  };
  const reason: Reason | null = state?.kind === 'updateRequired' ? state.reason : null;
  // The last reason shown, kept while a re-run is booting (state null), so Try again can show it is busy, and
  // kept when the re-run lands on `unreachable`, so the page does not go blank with no control.
  const [shown, setShown] = useState<Reason | null>(null);
  const keep = state === null || state.kind === 'unreachable';
  if (!keep && shown !== reason) setShown(reason);
  const current = keep ? shown : reason;

  if (current === 'version') {
    const onUpdate = () => {
      const url = storeUrl();
      if (url === null) {
        retry();
        return;
      }
      // The Play Store page opens in the store or the browser; a refusal leaves M10 as it is.
      Linking.openURL(url).catch(() => undefined);
    };
    return (
      <UpdateRequiredScreen
        kind="update"
        onUpdate={onUpdate}
        retrying={state === null}
        {...emergencyProps}
      />
    );
  }
  if (current === 'maintenance') {
    return (
      <UpdateRequiredScreen
        kind="maintenance"
        until={MAINTENANCE_END_UNKNOWN}
        onRetry={retry}
        retrying={state === null}
        {...emergencyProps}
      />
    );
  }
  return null;
}
