// The boot feature's screens (05 §2: a route file imports a feature only through its index).
export { NotFoundRoute, NotFoundScreen, type NotFoundScreenProps } from './screens/NotFoundScreen';
export {
  UpdateRequiredScreen,
  type UpdateRequiredScreenProps,
} from './screens/UpdateRequiredScreen';
export { UpdateRequiredRoute } from './screens/UpdateRequiredRoute';
// The boot gate (05 §6.1, §3.1): the provider, its hook and the redirect, which the root layout mounts.
export { BootProvider, useBoot, type BootProviderProps, type BootValue } from './BootProvider';
export { BootRedirect } from './BootRedirect';
export { BootCover } from './BootCover';
export { bootHref, isAllowed, isUnguarded } from './boot-href';
export { Splash, type SplashProps } from './components/Splash';
export { BuildProblemScreen } from './screens/BuildProblemScreen';
export {
  BootUnreachableScreen,
  type BootUnreachableScreenProps,
} from './screens/BootUnreachableScreen';
export type { BootState } from './boot-machine';
export { BOOT_TIMEOUT_MS, readPublicConfig } from './public-config';
