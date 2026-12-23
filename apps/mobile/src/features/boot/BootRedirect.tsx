// The boot gate's redirect (05 §3.1; B24): Stack.Protected has no redirectTo before SDK 58, so when the boot
// state does not allow the current path, the gate replaces it with the state's route. Nothing happens while
// the boot runs or when the server is unreachable (BootCover draws those states, #208). It draws nothing.
import { usePathname, useRouter } from 'expo-router';
import { useEffect } from 'react';
import { useBoot } from './BootProvider';
import { bootHref, isAllowed } from './boot-href';

export function BootRedirect(): null {
  const { state } = useBoot();
  const pathname = usePathname();
  const router = useRouter();
  useEffect(() => {
    if (state === null || isAllowed(state, pathname)) return;
    const href = bootHref(state, pathname);
    if (href !== null) router.replace(href);
  }, [state, pathname, router]);
  return null;
}
