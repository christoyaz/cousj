// `auth/goodbye` (05 §3.2, as built; B43): reads the due date from the route's params and sends Done to the sign-in
// page. The page is unguarded (boot-href.ts): the member is signed out when it opens.
import { useLocalSearchParams, useRouter } from 'expo-router';
import { GoodbyeScreen } from './GoodbyeScreen';

export function GoodbyeRoute() {
  const router = useRouter();
  const { due } = useLocalSearchParams<{ due?: string }>();
  return <GoodbyeScreen due={due} onDone={() => router.replace('/welcome')} />;
}
