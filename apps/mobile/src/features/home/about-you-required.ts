// First run's About you asked again (05 M06b; 02 S0-124b: faculty and campus are required to finish it; B24).
// Whether the first run finished is the server's "Before you start" flag, so a member who closed the app on About
// you boots as `active`: Home, where they land, reads the own profile and sends them back while one of the two is
// missing. It asks only once the boot says `active`: Home is also mounted under M01's splash and before the gate's
// redirect to "Before you start", where the profile may answer first. Three more limits, so nobody is stuck or pulled away: only when there are faculties to choose from (About
// you cannot be finished without one, and the page has no way out); only while Home is in front; and decided once,
// so clearing the faculty later in Edit profile does not restart the first run. A read that fails leaves them on
// Home, and a later start asks again. A screen rule, not a guard: the server does not depend on either value.
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useBoot } from '../boot';
import { useFaculties, useMyProfile } from '../profile';

export function useAboutYouRequired(): void {
  const router = useRouter();
  const { state } = useMyProfile();
  const { query } = useFaculties();
  const decided = useRef(false);
  const active = useBoot().state?.kind === 'active';
  const missing =
    state.kind === 'ready'
      ? state.profile.faculty === null || state.profile.homeCampusId === null
      : null;
  const canAsk = query.status === 'ready' && query.faculties.length > 0;
  useFocusEffect(
    useCallback(() => {
      if (!active || decided.current || missing === null || (missing && !canAsk)) return;
      decided.current = true;
      if (missing) router.replace('/about-you');
    }, [active, missing, canAsk, router]),
  );
}
