// The auth feature's public API (05 §2: a feature is imported only through its index).
export { CallbackRoute } from './screens/CallbackRoute';
export { SignedOutRedirect } from './screens/SignedOutRedirect';
export { SigningInScreen } from './screens/SigningInScreen';
export { WelcomeRoute } from './screens/WelcomeRoute';
export { WelcomeScreen, welcomeStateFor, type WelcomeState } from './screens/WelcomeScreen';
export {
  completeCallback,
  isStepUpRunning,
  signIn,
  signOut,
  STEP_UP_PROMPT,
  type AuthBrowser,
  type Provider,
  type SignInDeps,
  type SignInResult,
} from './sign-in';
export { signInBuild } from './sign-in-build';
