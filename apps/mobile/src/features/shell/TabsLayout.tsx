// The `(tabs)` layout (05 §3.2, §3.3; ADR 0011): the app's tab bar fed with the tab counts (B25). The signed-in
// shell is where push registers at each boot (05 §10.2 step 3; B25) and where the user: topic is joined, so the bell
// and the inbox hear a new notification (B25), and where account.changed runs the boot gate again (05 §8).
import { AppTabs } from '../../ui';
import { useBoot } from '../boot';
import { useHowItWorksIntro } from '../home';
import { useNotificationTopic, usePushOpen, usePushRegistration } from '../notifications';
import { useTabCounts } from './useTabCounts';

export function TabsLayout() {
  const { state, recheck } = useBoot();
  const active = state?.kind === 'active';
  usePushRegistration({ active });
  usePushOpen({ active });
  useNotificationTopic({ active, onAccountChanged: recheck });
  const { visible } = useHowItWorksIntro();
  return <AppTabs counts={useTabCounts({ active })} behindSheet={visible} />;
}
