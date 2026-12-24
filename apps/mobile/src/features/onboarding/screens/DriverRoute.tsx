// M08 "Before you drive" wired to the server (05 §5 M08, S0-81; §6.1; B24): what the `(app)/driver` route
// shows. It is DriverAttestationScreen; Confirm sends both statements at the wording version shown
// (driver-wording.ts, 08 §20.8) through useAttestDriver, and while it runs Confirm is busy and the boxes are
// locked. Once recorded the page goes back to the trip being written (05 M08: "then back to the trip being
// written"), or to the index when nothing pushed it; a refusal is a snackbar with its sentence, as on M06's
// route, and the boxes unlock as they were. Back leaves the same way with nothing recorded. A page left before the answer drops it. Nothing opens this page
// yet: the publish flow pushes '/driver' on driver_attestation_required.
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { errorText, type ErrorText } from '../../../lib/errors';
import { useAppTheme } from '../../../theme/theme';
import { AppSnackbar } from '../../../ui';
import { useAttestDriver } from '../queries';
import { DriverAttestationScreen } from './DriverAttestationScreen';

/** The code errors.unknown shows: the page's ID, the one reference this page has to give help. */
const REF = 'M08';

export function DriverRoute() {
  const router = useRouter();
  const theme = useAppTheme();
  const { t } = useTranslation();
  const { bottom } = useSafeAreaInsets();
  const { submitting, attest } = useAttestDriver();
  // The refusal's sentence stays while the snackbar fades out.
  const [refusal, setRefusal] = useState<ErrorText | null>(null);
  const [refused, setRefused] = useState(false);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const onConfirm = () => {
    setRefused(false);
    void attest().then((result) => {
      if (result === null) return;
      if (result.ok) {
        leave();
        return;
      }
      setRefusal(errorText(result.error, REF));
      setRefused(true);
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <DriverAttestationScreen onConfirm={onConfirm} onBack={leave} submitting={submitting} />
      {/* The snackbar sits above the bottom inset, over the page. */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          top: theme.space['0'],
          start: theme.space['0'],
          end: theme.space['0'],
          bottom,
        }}
      >
        <AppSnackbar
          visible={refused}
          message={refusal === null ? '' : t(refusal.key, refusal.params)}
          onDismiss={() => setRefused(false)}
          testID="driver-refusal"
        />
      </View>
    </View>
  );
}
