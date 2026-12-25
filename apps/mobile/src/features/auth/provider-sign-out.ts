// The second half of Sign out on the test server (05 §6.1 Sign-out; 08 §5.7, the student's "B on test server
// only"): Keycloak's own session stays in the phone's browser after the app's sign-out, and the next persona is
// then refused. This reads whether there is a logout page to open (which needs the server's provider) and
// gives back the function that opens it; the sign-out opens it after the phone is signed out. No network, another
// provider, the production build or a build that names no page give null. Neither half ever rejects.
import { getPublicConfig } from '@cousj/api-client';
import Constants from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import { getEnv, type AppEnv } from '../../lib/env';
import { getSupabase } from '../../lib/supabase';
import { SIGN_OUT_REDIRECT_PATH, endSessionFor } from './sign-in';
import { signInBuild } from './sign-in-build';

/** How long the provider's read may take before the sign-out goes on without the page. */
const CONFIG_WAIT_MS = 3_000;

async function readProvider() {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const config = await Promise.race([
      getPublicConfig(getSupabase(), controller.signal),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => {
          controller.abort();
          resolve(null);
        }, CONFIG_WAIT_MS);
      }),
    ]);
    return config?.provider ?? null;
  } finally {
    clearTimeout(timer);
  }
}

export async function prepareProviderSignOut(): Promise<(() => Promise<void>) | null> {
  try {
    const appEnv = Constants.expoConfig?.extra?.['appEnv'] as AppEnv;
    const endSessionUrl = getEnv(appEnv).idpEndSessionUrl;
    // The build's way back, under its scheme (sign-in-build.ts).
    const callback = signInBuild()?.redirectTo;
    if (endSessionUrl === undefined || callback === undefined) return null;
    const redirectTo = `${callback.split('://')[0]}://${SIGN_OUT_REDIRECT_PATH}`;
    const url = endSessionFor(
      { provider: await readProvider(), appEnv, endSessionUrl },
      redirectTo,
    );
    if (url === null) return null;
    return async () => {
      try {
        await WebBrowser.openAuthSessionAsync(url, redirectTo);
      } catch {
        // A page that cannot open changes nothing: the phone is signed out already.
      }
    };
  } catch {
    return null;
  }
}
