// The profile feature's public API (05 §2: a feature is imported only through its index). B26's screens are
// pure, fed by props; the containers (ProfileTab, PersonCardRoute, EditProfileRoute) read the data and
// navigate, and the route files re-export them.
export { EditProfileRoute } from './screens/EditProfileRoute';
export {
  EditProfileScreen,
  type EditProfileScreenProps,
  type FacultyChoice,
} from './screens/EditProfileScreen';
export { usePersonCard, type PersonCardQuery } from './profile-reads-queries';
export { PersonCardRoute } from './screens/PersonCardRoute';
export { PersonCardScreen, type PersonCardScreenProps } from './screens/PersonCardScreen';
export {
  ProfileScreen,
  type ProfileDestination,
  type ProfileScreenProps,
} from './screens/ProfileScreen';
export { ProfileTab } from './screens/ProfileTab';
// M06b's page (onboarding) saves the first run's faculty and campus through the same two calls as M44.
export { useFaculties } from './profile-reads-queries';
export { useMyProfile, useSaveMyProfile, type MyProfile } from './queries';
