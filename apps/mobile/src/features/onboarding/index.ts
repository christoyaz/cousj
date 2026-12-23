// The onboarding feature's public API (05 §2: a feature is imported only through its index).
// PageHeadline is shared with M09 (features/restricted), a page in the first-run page's pattern (S0-82).
export { PageHeadline } from './components/PageHeadline';
export { CharterRoute } from './screens/CharterRoute';
export { CharterScreen, type CharterScreenProps, type LegalText } from './screens/CharterScreen';
export {
  DriverAttestationScreen,
  type DriverAttestationScreenProps,
} from './screens/DriverAttestationScreen';
export { DriverRoute } from './screens/DriverRoute';
export {
  AboutYouScreen,
  type AboutYouScreenProps,
  type ChoiceGroup,
} from './screens/AboutYouScreen';
export { AboutYouRoute } from './screens/AboutYouRoute';
