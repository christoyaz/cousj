// The trip feature's public API (05 §2: a feature is imported only through its index).
export {
  RequestSeatSheet,
  type RequestSeatSheetProps,
  type RequestStop,
} from './screens/RequestSeatSheet';
export {
  TripDetailSheet,
  type TripDetailSheetProps,
  type TripDetailViewer,
} from './screens/TripDetailSheet';
export { tripDay } from './trip-day';
export { FloatingBack } from './components/FloatingBack';
export { geoIntentUrl, googleMapsUrl, type NavStop, wazeUrl } from './navigate';
export { PassengerTrip, type PassengerTripProps } from './screens/PassengerTrip';
export {
  appError,
  useRequestSeat,
  useWithdrawRequest,
  useWrite,
  type RequestSeatResult,
  type WithdrawResult,
} from './request-mutations';
// B28: the driver's sheet and M26's route, which hands every other relation to PassengerTrip.
export { DriverTripSheet, type DriverTripSheetProps } from './screens/DriverTripSheet';
export { TripRoute } from './screens/TripRoute';
// B36 part 4c: M30's page, and the driver's page with M31's sheet.
export { EditTripRoute } from './screens/EditTripRoute';
// B38: M36's driver view (the passenger's view is part 2).
export { TripDayRoute } from './screens/TripDayRoute';
export { TripDayScreen, type TripDayScreenProps } from './screens/TripDayScreen';
// B38: M37's Navigate hand-off (the chooser the first time, then the saved app).
export { NavigateRoute } from './screens/NavigateRoute';
export { DriverCancelSheet, type DriverCancelSheetProps } from './screens/DriverCancelSheet';
export { DriverTripPage, type DriverTripPageProps } from './screens/DriverTripPage';
// B26 (M64): the per-device Navigate preference that Settings changes and M37 will read.
export {
  getNavApp,
  NAV_APP_KEY,
  setNavApp,
  type NavApp,
  type PreferenceStore,
} from './nav-preference';
export { FindPassengersRoute } from './screens/FindPassengersRoute';
export {
  FindPassengersScreen,
  type FindPassengersScreenProps,
} from './screens/FindPassengersScreen';
