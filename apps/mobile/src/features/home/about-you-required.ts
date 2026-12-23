// First run's About you asked again (05 M06b; 02 S0-124b: faculty and campus are required to finish it; B24).
// Whether the first run finished is the server's "Before you start" flag, so a member who closed the app on About
// you boots as `active`: Home, where they land, reads the own profile and sends them back while one of the two is
// missing. A profile that cannot be read leaves them on Home, and a later start asks again. A screen rule, not a
// guard: the server does not depend on either value.
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useMyProfile } from '../profile';

export function useAboutYouRequired(): void {
  const router = useRouter();
  const { state } = useMyProfile();
  const asked = useRef(false);
  const missing =
    state.kind === 'ready' &&
    (state.profile.faculty === null || state.profile.homeCampusId === null);
  useEffect(() => {
    if (!missing || asked.current) return;
    asked.current = true;
    router.replace('/about-you');
  }, [missing, router]);
}
