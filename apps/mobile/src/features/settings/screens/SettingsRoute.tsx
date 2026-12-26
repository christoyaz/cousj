// M64's route (05 §3.2 `(app)/settings`; B26): what the route file re-exports. It reads the phone's states
// (the OS notification permission, Android's location permission; iOS has no read that never prompts, so its
// location says "See your phone settings") and the saved navigation app, and reads the states again when the
// app comes back to the front, as from the phone's settings. A choice of navigation app is saved by name on
// this phone only; if the save fails the old one stays. A failed read shows "See your phone settings", never an error.
import { useEmergency } from '../../emergency';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { NavApp } from '../../trip';
import { phonePorts, type PhonePorts } from '../phone-ports';
import { useNotificationPreferences } from '../queries';
import { SettingsScreen, type PhoneState } from './SettingsScreen';

const NOTIFICATION_STATE = {
  granted: 'on',
  denied: 'off',
  undetermined: 'undetermined',
} as const;

function locationState(answer: boolean | null): PhoneState {
  if (answer === null) return 'unknown';
  return answer ? 'on' : 'off';
}

const DESTINATIONS = {
  emergency: '/emergency',
  about: '/settings/about',
  notificationTypes: '/settings/notifications',
  privacyNotice: '/legal/privacy_notice',
} as const;

export function SettingsRoute({ ports = phonePorts }: { ports?: PhonePorts } = {}) {
  const router = useRouter();
  const emergency = useEmergency().status === 'on';
  const [notifications, setNotifications] = useState<PhoneState | null>(null);
  const [location, setLocation] = useState<PhoneState | null>(null);
  const [navApp, setNavAppState] = useState<NavApp | null>(null);

  const types = useNotificationPreferences();
  const refreshTypes = types.refresh;

  const readStates = useCallback(() => {
    void ports
      .notifications()
      .then((state) => NOTIFICATION_STATE[state])
      .catch((): PhoneState => 'unknown')
      .then(setNotifications);
    void ports
      .location()
      .then(locationState)
      .catch((): PhoneState => 'unknown')
      .then(setLocation);
  }, [ports]);

  useEffect(() => {
    readStates();
    let live = true;
    void ports
      .getNavApp()
      .catch(() => null)
      .then((saved) => {
        if (live) setNavAppState(saved);
      });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        readStates();
        refreshTypes();
      }
    });
    return () => {
      live = false;
      subscription.remove();
    };
  }, [ports, readStates, refreshTypes]);

  return (
    <SettingsScreen
      notifications={notifications}
      location={location}
      navApp={navApp}
      android={ports.android}
      notificationTypes={types.query.status === 'ready'}
      emergency={emergency}
      onOpenPhoneSettings={ports.openSettings}
      onChooseNavApp={(app) => {
        ports.setNavApp(app).then(
          () => setNavAppState(app),
          () => undefined,
        );
      }}
      onOpen={(destination) => router.push(DESTINATIONS[destination])}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
