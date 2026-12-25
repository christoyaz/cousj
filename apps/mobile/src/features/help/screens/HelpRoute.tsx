// M67's route (05 M67, §3.2 `(public)/help`; B26): it reads the public support address (useSupportAddress, which
// anon may make, so Help works before sign-in, while restricted and during an update block), opens the mail
// app on Contact support or Report a problem with the app, and goes back, or to the start when Help was opened
// first (a deep link). A phone with no mail app leaves the screen as it is: the link's failure is dropped.
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Linking, Platform } from 'react-native';
import { getBuildInfo } from '../../../lib/buildInfo';
import { useContestWindow } from '../../trip/useContestWindow';
import { useSupportAddress } from '../queries';
import { supportMailUrl, type MailKind } from '../support-mail';
import { HelpScreen } from './HelpScreen';

export function HelpRoute() {
  const router = useRouter();
  const { t } = useTranslation();
  const support = useSupportAddress();
  const contestMinutes = useContestWindow(true);
  const address = support.status === 'ready' ? support.address : null;

  const open = (kind: MailKind) => {
    if (address === null) return;
    const build = {
      ...getBuildInfo(),
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    } as const;
    Linking.openURL(supportMailUrl(address, kind, build, t)).catch(() => undefined);
  };

  return (
    <HelpScreen
      contact={
        support.status === 'loading'
          ? { status: 'loading' }
          : { status: 'ready', available: address !== null }
      }
      onRetry={support.status === 'ready' && support.failed ? support.retry : undefined}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
      onContact={() => open('contact')}
      onReport={() => open('problem')}
      contestMinutes={contestMinutes}
    />
  );
}
