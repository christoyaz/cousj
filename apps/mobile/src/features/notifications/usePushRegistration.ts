// The registration at each boot (05 §10.2 step 3; B25): once the boot gate let the member into the shell, a
// new token is watched for, Android's channels are made in the member's language, and the token is registered
// if notifications are already on. It never shows the prompt (that is the just-in-time sheet's) and never
// unregisters (sign-out does). While they are off, each return to the foreground asks again, for the member who
// turns them on in the phone's settings (05 §10.2 steps 3 and 4). A failure is swallowed: the inbox works without push.
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';
import type { PushRegistrar } from '../../lib/push';
import { appPushRegistrar } from '../../lib/push-native';

export interface PushRegistrationOptions {
  /**
   * The boot gate let an active member into the shell (useBoot's state is `active`). The shell's routes render while
   * the boot runs and before it sends a member elsewhere, so nothing registers until then (critical review
   * round 1 of part 3, finding 1): no token leaves a signed-out, restricted or onboarding phone.
   */
  active: boolean;
  /** The app's registrar when left out. */
  registrar?: PushRegistrar;
}

export function usePushRegistration({ active, registrar }: PushRegistrationOptions): void {
  const { t } = useTranslation();
  // The newest translator, read when the channels are made, so a new `t` does not register again.
  const translate = useRef(t);
  useEffect(() => {
    translate.current = t;
  });
  useEffect(() => {
    if (!active) return undefined;
    const current = registrar ?? appPushRegistrar();
    const watching = current.watch();
    let off = false;
    const register = async () => {
      off = (await current.register()).kind === 'off';
    };
    void (async () => {
      await current.createChannels((key) => translate.current(key));
      await register();
    })().catch(() => undefined);
    const returns = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !off) return;
      off = false;
      void register().catch(() => undefined);
    });
    return () => {
      returns.remove();
      watching.remove();
    };
  }, [active, registrar]);
}
