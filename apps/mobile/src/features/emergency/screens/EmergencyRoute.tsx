// M50's route (05 §3.2 `(public)/emergency`, a modal; X5): no guard, so it opens before sign-in and offline,
// but only while features.urgence is on. A call hands the number to the phone's dialler (`tel:`, no
// permission); where there is none, an alert says to call. Share trip details reads get_trip_share_card for
// the trip it was opened from and opens the OS share sheet with text only; nothing goes anywhere else.
import { getTripShareCard } from '@cousj/api-client';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Linking, Share, View } from 'react-native';
import { getSupabase } from '../../../lib/supabase';
import { shareText } from '../share-text';
import { EMERGENCY_TIMEOUT_MS, useEmergency } from '../useEmergency';
import { EmergencyScreen } from './EmergencyScreen';

export function EmergencyRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const { tripId } = useLocalSearchParams<{ tripId?: string }>();
  const { status, numbers } = useEmergency();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (status === 'off') router.replace('/');
  }, [status, router]);

  const call = (number: string) => {
    Linking.openURL(`tel:${number}`).catch(() =>
      Alert.alert(t('emergency.call.fallback', { number })),
    );
  };

  const share = async (id: string) => {
    setBusy(true);
    setFailed(false);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMERGENCY_TIMEOUT_MS);
    try {
      const card = await getTripShareCard(getSupabase(), id, controller.signal);
      if (card.error !== null) setFailed(true);
      // A dismissed or refused share sheet leaves the screen as it is.
      else await Share.share({ message: shareText(card.data, t) }).catch(() => undefined);
    } catch {
      setFailed(true);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  };

  if (status !== 'on') return <View style={{ flex: 1 }} />;
  return (
    <EmergencyScreen
      numbers={numbers}
      share={tripId === undefined ? null : { busy, onPress: () => void share(tripId) }}
      shareFailed={failed}
      onCall={call}
      onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}
