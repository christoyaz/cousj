// openLink (05 §19.2 day-02; B38): the one place the app hands a link to the phone (the Navigate chooser). Every
// build opens it with Linking.openURL. Only an e2e build (`extra.e2eBuild`, set by app.config.ts for the e2e profile
// and for the Android e2e run's development build; fictitious data, never shipped) opens nothing: it keeps the link
// as the "last opened link" that ui/E2eUrlLog shows, so a phone flow can assert which link the app built, and an
// emulator does not leave the app for a browser or a map app that is not there. A build whose config says nothing is
// never taken for e2e, so a real link is not held back by a missing value.
// The link is a value of this module and nothing else: it is never logged, stored or sent (05 §3: no coordinate in a
// log), and a production build never reaches the recording.
import Constants from 'expo-constants';
import { Linking } from 'react-native';

let last: string | undefined;
const listeners = new Set<() => void>();

/** True in an e2e build only (app.config.ts `extra.e2eBuild`); false when the config says nothing. */
export const isE2eBuild = (): boolean => Constants.expoConfig?.extra?.['e2eBuild'] === true;

/** The last link the e2e build was asked to open; undefined before one, and in every other build. */
export function lastOpenedUrl(): string | undefined {
  return last;
}

/** Tells `listener` after each recorded link; the returned function stops it (useSyncExternalStore's shape). */
export function subscribeOpenedUrl(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Keeps `url` as the last opened link. Not called outside the e2e build's openLink (and tests). */
export function recordOpenedUrl(url: string): void {
  last = url;
  listeners.forEach((listener) => listener());
}

/** For tests: forgets the last link. */
export function resetOpenedUrl(): void {
  last = undefined;
  listeners.forEach((listener) => listener());
}

/** Hands `url` to the phone, which may refuse it (the promise rejects); in the e2e build it only records it. */
export async function openLink(url: string): Promise<void> {
  if (isE2eBuild()) {
    recordOpenedUrl(url);
    return;
  }
  await Linking.openURL(url);
}
