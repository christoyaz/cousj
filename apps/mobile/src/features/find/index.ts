// The find feature's public API (05 §2: a feature is imported only through its index): M22 "Where to?",
// M23 the results, and the form the two share (B30); the two routes wired, and the find session the trip page reads
// for a trip of the results (B31).
export {
  canSearch,
  findFormReducer,
  initialFindForm,
  type FindForm,
  type FindPlace,
  type FindFormAction,
} from './form';
export {
  SearchResultsScreen,
  type SearchResult,
  type SearchResultsScreenProps,
  type SearchResultsState,
} from './screens/SearchResultsScreen';
export { WhereToScreen, type WhereToScreenProps } from './screens/WhereToScreen';
export { FindRoute } from './screens/FindRoute';
export { ResultsRoute } from './screens/ResultsRoute';
export {
  currentSearch,
  forgetFind,
  forgetProspect,
  heldProspect,
  holdProspect,
  prospectTrip,
  releaseProspect,
  rememberResults,
  startSearch,
  type FindSearch,
  type Prospect,
} from './session';
export { FIND_HORIZON_DAYS } from './search-window';
export { SavedRidesRoute } from './screens/SavedRidesRoute';
