// The gallery's door (07 §11.6): a developer tool, so only the development and e2e builds open it. A staging or
// production build, or one whose profile is unknown, goes home.
import Constants from 'expo-constants';
import { Redirect } from 'expo-router';
import { GalleryScreen } from './GalleryScreen';

export function galleryAllowed(appEnv: unknown): boolean {
  return appEnv === 'development' || appEnv === 'e2e';
}

export function GalleryRoute() {
  if (!galleryAllowed(Constants.expoConfig?.extra?.['appEnv'])) return <Redirect href="/" />;
  return <GalleryScreen />;
}
