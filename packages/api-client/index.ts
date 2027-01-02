// @cousj/api-client (design 09 §2.6, rule 3): only this package imports @supabase/supabase-js, so the app and
// the console reach Supabase through it. B08a starts it with the client factory and the auth types the app's
// sign-in needs; B11c adds the generated database types (pnpm db:types); B12 makes every client speak the
// pinned Realtime protocol version and hand each refreshed token to the socket (01 §12, §7.4; 05 §8; PLAN
// trap F14; tested in src/realtime.test.ts); the typed RPC wrappers come with their steps: B08b starts them
// with getPublicConfig, whose answer @cousj/schemas parses; B24 adds the first run's two reads and three writes;
// B26 adds the member's own profile (getMyProfile, updateMyProfile); B30 the search (searchTrips,
// getMyRecentCampuses); B25 adds the push token writes (registerPushToken, unregisterPushToken); B28 the active
// campuses, the publish write, the driver's trip page and the live-location grant (listCampuses, publishTrip,
// getTrip, recordConsent); B31 the requester's trip page and the request writes (createRideRequest,
// withdrawRideRequest); B19 the console's staff calls (adminWhoami, adminSessionStart); B27 the pin picker's check
// and its two lists (quotePin, listPlaces, getMyRecentPins).
import { createClient as createSupabaseClient } from '@supabase/supabase-js';

export type {
  RealtimeChannel,
  Session,
  SupabaseClient,
  SupportedStorage,
} from '@supabase/supabase-js';
export type { Database, Json } from './src/database.types.ts';
export type {
  AccountState,
  AgeConfirmation,
  AwaitedDocumentKind,
  DriverAttestation,
  LegalAcceptance,
  LegalDocument,
  LegalDocumentKind,
  MapConfig,
  PublicConfig,
  RpcError,
} from '@cousj/schemas';
export { LEGAL_DOCUMENT_KINDS } from '@cousj/schemas';
// B25: the inbox's answers.
export type {
  InboxNotification,
  MarkedCount,
  NotificationPage,
  UnreadCounts,
} from '@cousj/schemas';
export {
  getLegalDocument,
  getMyAccountState,
  type AccountStateClient,
  type LegalDocumentClient,
  type ReadError,
  type RpcResult,
} from './src/first-run-reads.ts';
export {
  acceptLegalDocument,
  attestDriver,
  confirmAge18,
  type AgeConfirmationClient,
  type DriverAttestationClient,
  type DriverStatements,
  type LegalAcceptanceClient,
} from './src/first-run-writes.ts';
export {
  getUnreadCounts,
  listNotifications,
  markNotificationsRead,
  type MarkNotificationsReadClient,
  type NotificationListClient,
  type NotificationPageQuery,
  type UnreadCountsClient,
} from './src/inbox.ts';
// B35: the chat's calls and the conversation: topic.
export type {
  ChatPerson,
  ChatThreadTrip,
  Conversation,
  ConversationRead,
  LastMessage,
  Message,
  MessageKind,
  MessagePage,
  QuickReplyCode,
  SentMessage,
} from '@cousj/schemas';
export { QUICK_REPLY_CODES } from '@cousj/schemas';
export {
  listConversations,
  listMessages,
  markConversationRead,
  sendMessage,
  subscribeConversation,
  type ConversationChannel,
  type ConversationListClient,
  type ConversationReadClient,
  listGroupConversations,
  listGroupMessages,
  markGroupRead,
  sendGroupMessage,
  type GroupListClient,
  type GroupPageClient,
  type GroupReadClient,
  type GroupSendClient,
  type ConversationTopicClient,
  type ConversationTopicHandlers,
  type MessageContent,
  type MessageListClient,
  type MessagePageQuery,
  type SendMessageClient,
} from './src/chat.ts';
// B38 part 1d: the trip: topic.
export {
  subscribeTrip,
  type TripChannel,
  type TripTopicClient,
  type TripTopicHandlers,
} from './src/trip-topic.ts';
export { getPublicConfig, type PublicConfigClient } from './src/public-config.ts';
// B19: the console's staff calls.
export type { SessionStart, StaffAccountStatus, StaffRole, StaffWhoami } from '@cousj/schemas';
export {
  adminSessionStart,
  adminWhoami,
  type SessionStartClient,
  type WhoamiClient,
} from './src/console-staff.ts';
// B20: the console's Audit trail block.
export type { AuditActor, AuditCursor, AuditEntry, AuditList, AuditListRow } from '@cousj/schemas';
export {
  adminEntityAudit,
  adminListAudit,
  type AuditFilter,
  type AuditListClient,
  type EntityAuditClient,
} from './src/console-audit.ts';
// B40: the console's report reads.
export type {
  ReportAction,
  ConversationMessage,
  RemovedMessage,
  ReportCategory,
  ReportConversation,
  ReportDetail,
  ReportList,
  ReportListRow,
  ReportSource,
  ReportStatus,
  SecurityCancel,
} from '@cousj/schemas';
export {
  adminAssignReport,
  adminDismissReport,
  adminEscalateReport,
  adminGetReport,
  adminGetReportConversation,
  adminListReports,
  adminGetReportPhoto,
  adminRemovePhoto,
  adminRemoveMessage,
  adminReopenReport,
  adminSecurityCancel,
  DEFAULT_REPORT_STATUSES,
  REPORT_CATEGORIES,
  REPORT_SOURCES,
  REPORT_STATUSES,
  reportFilterArgs,
  adminLiftDepartedBan,
  adminSanctionDeparted,
  type DepartedClient,
  type GetReportClient,
  type ListReportsClient,
  type RemoveMessageRequest,
  type RemovePhotoClient,
  type RemovePhotoRequest,
  type ReportPhotoClient,
  type ReportActionClient,
  type ReportConversationClient,
  type ReportFilter,
  type ReportListRequest,
  type SecurityCancelClient,
  type SecurityCancelRequest,
} from './src/console-reports.ts';
export type { PushRegistration, PushUnregistration } from '@cousj/schemas';
export {
  registerPushToken,
  unregisterPushToken,
  type DevicePlatform,
  type PushRegistrationClient,
  type PushTokenRegistration,
  type PushUnregistrationClient,
} from './src/push-tokens.ts';
// B14b part C: the map's tile, glyph and sprite URLs, or the OpenFreeMap fallback.
export { getMapConfig } from './src/map-config.ts';
export type { TransportError, TransportErrorCode } from './src/transport-error.ts';
export * from './src/profile-reads.ts';
// B30: the search and the "Where to?" recent campuses.
export type {
  LatLng,
  RecentCampus,
  SearchAreaStop,
  SearchEndStop,
  SearchPointStop,
  SearchStop,
  SearchTrip,
  TripDirection,
} from '@cousj/schemas';
export {
  getMyRecentCampuses,
  getSearchTimeWindow,
  SEARCH_FUNCTION_TIMEOUT_MS,
  searchTrips,
  type RecentCampusesClient,
  type SearchTimeWindowClient,
  type SearchTripsClient,
  type SearchTripsQuery,
  type SearchTripsResult,
} from './src/search.ts';
// B28: the publish write, the driver's trip page and the live-location grant.
export type {
  Campus,
  CampusPoint,
  ConsentPurpose,
  ConsentRecord,
  DriverTrip,
  PublishedTrip,
  TripDirectionValue,
  TripPoint,
  TripStatus,
  TripStop,
} from '@cousj/schemas';
export { getContestWindow } from './src/contest-window.ts';
export {
  getTrip,
  listCampuses,
  listCampusPoints,
  publishSeries,
  publishTrip,
  recordConsent,
  withdrawConsent,
  type ConsentClient,
  type PriceChoice,
  type PublishRepeat,
  type PublishSeriesInput,
  type PublishTripClient,
  type PublishTripInput,
  type TripClient,
} from './src/trip.ts';
// B31: the requester's trip page (through getTrip) and the request writes.
// B33 part 2: the request reads for M13 and M29.
export type {
  MyBooking,
  MyRideRequest,
  PassengerTrip,
  PassengerTripPerson,
  PassengerTripStop,
  RequesterTrip,
  RequesterTripEnd,
  RideRequestAccepted,
  RideRequestBox,
  RideRequestCreated,
  RideRequestDeclined,
  RideRequestDetail,
  RideRequestMember,
  RideRequestRow,
  RideRequestTrip,
  RideRequestWithdrawn,
} from '@cousj/schemas';
export {
  acceptRideRequest,
  createRideRequest,
  declineRideRequest,
  getRideRequest,
  listRideRequests,
  withdrawRideRequest,
  type AcceptRideRequestInput,
  type CreateRideRequestInput,
  type RideRequestClient,
  type RideRequestReadsClient,
} from './src/ride-requests.ts';
export type { PassengerPin, PassengerPinTimeKind } from '@cousj/schemas';
export { searchPassengerRequests, type PassengerPinsClient } from './src/passenger-pins.ts';
export { createInvite, type CreateInviteInput, type InviteClient } from './src/invites.ts';
export {
  cancelPassengerRequest,
  createPassengerRequest,
  listMyPassengerRequests,
  type CreatePassengerRequestInput,
  type MyPassengerRequestsClient,
} from './src/my-passenger-requests.ts';
export type { PinQuotePlace } from '@cousj/schemas';
export {
  quoteEdit,
  getPinRefine,
  quoteInsert,
  quoteInvite,
  quoteInviteForRequest,
  quotePin,
  quotePublish,
  type EditQuote,
  type EditQuoteInput,
  type InsertQuote,
  type InviteQuote,
  type InviteQuoteInput,
  type PinQuote,
  type PinRefineAnswer,
  type PinQuoteInput,
  type PublishQuote,
  type PublishQuoteInput,
  type TripQuoteClient,
} from './src/trip-quote.ts';
// B27: the pin picker's Common spots and Recent lists.
export type { Place, PlaceKind, RecentPin } from '@cousj/schemas';
export {
  getMyRecentPins,
  listPlaces,
  type PlacesClient,
  type RecentPinsClient,
} from './src/places.ts';
// B43: the account deletion's calls (M61).
export {
  getDeletionBlockers,
  requestAccountDeletion,
  type AccountDeletionClient,
} from './src/account-deletion.ts';
export type { DeletionBlocker, DeletionRequest } from '@cousj/schemas';
// B43: the privacy centre's reads.
export {
  getDataExport,
  getPrivacySummary,
  listMyConsents,
  requestDataExport,
  signDataExport,
  type ConsentsClient,
  type DataExportClient,
  type ExportFunctionClient,
  type PrivacySummaryClient,
} from './src/privacy.ts';
export type {
  Consent,
  PrivacySummary,
  ConsentListPurpose,
  DataExportRead,
  DataExportRow,
  DataExportStatus,
  ExportFile,
} from '@cousj/schemas';
export { CONSENT_LIST_PURPOSES } from '@cousj/schemas';

// B38b: the driver's arrival times.
export { etaLive, type EtaLiveClient, type EtaLiveInput } from './src/eta-live.ts';

// B38a: the driver's end of the live: topic.
export {
  LIVE_ENDED_EVENT,
  LIVE_POS_EVENT,
  openLiveChannel,
  type LiveChannel,
  type LiveChannelClient,
  type LiveRealtimeChannel,
} from './src/live.ts';

// B38a passenger side: the booked passenger's end of the live: topic.
export {
  getWatchedSession,
  LIVE_WATCH_MIN_GAP_MS,
  LIVE_WATCH_READ_TIMEOUT_MS,
  liveWatchPorts,
  watchLiveCar,
  type LiveWatch,
  type LiveWatchChannel,
  type LiveWatchChannels,
  type LiveWatchHandlers,
  type LiveWatchPorts,
} from './src/live-watch.ts';

// B38a client part 4: the driver's session restart after a roster change.
export {
  getOwnLiveSession,
  startLiveSession,
  subscribeLiveRestart,
  type LiveRestartChannel,
  type LiveRestartClient,
  type LiveRestartHandlers,
  type LiveSessionClient,
} from './src/live-session.ts';

// B25: the member's own user: topic, shared by its listeners (live.restart now, notification.created next).
export {
  subscribeGroupRoster,
  subscribeNotifications,
  type NotificationHandlers,
  type UserTopicChannel,
  type UserTopicClient,
} from './src/user-topic.ts';

/** What bindRealtimeAuth needs of a client: its auth events and its socket (a SupabaseClient has both). */
export interface RealtimeAuthTarget {
  auth: {
    onAuthStateChange(
      callback: (event: string, session: { access_token: string } | null) => void,
    ): {
      data: { subscription: { unsubscribe(): void } };
    };
  };
  realtime: { setAuth(token?: string | null): Promise<void> };
}

/**
 * The Realtime protocol version every client speaks (01 §12). 1.0.0 sends text frames with JSON only; 2.0.0,
 * realtime-js's default, adds binary frames for broadcast. The WAF integration sheet (01 §7.4) names the
 * frame types from this pin, so a change here changes the sheet (src/realtime.test.ts turns red).
 */
export const REALTIME_VSN = '1.0.0';

/** The WebSocket frame types that REALTIME_VSN uses, for the WAF integration sheet (01 §7.4). */
export const REALTIME_FRAMES: readonly ['text'] = ['text'];

/**
 * Hands every new access token to the Realtime socket (PLAN F14): Realtime keeps a channel's authorisation
 * until the token expires, then drops it, so a long session needs each refreshed token. supabase-js does the
 * same internally today; this keeps it true if that changes (05 §8 left it to verify, which B12 did).
 */
export function bindRealtimeAuth(client: RealtimeAuthTarget): { unsubscribe(): void } {
  const { data } = client.auth.onAuthStateChange((event, session) => {
    if ((event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') && session !== null) {
      void client.realtime.setAuth(session.access_token);
    }
  });
  return data.subscription;
}

/** supabase-js's createClient, with the pinned protocol version and the token hand-over on every client. */
export const createClient = ((
  url: string,
  key: string,
  options?: Parameters<typeof createSupabaseClient>[2],
) => {
  const client = createSupabaseClient(url, key, {
    ...options,
    realtime: { ...options?.realtime, vsn: REALTIME_VSN },
  });
  bindRealtimeAuth(client);
  return client;
}) as typeof createSupabaseClient;
export {
  getMyHomePoint,
  setMyHomePoint,
  type HomePointClient,
  type SetHomePointClient,
} from './src/home-point.ts';
export {
  getMyProfile,
  updateMyProfile,
  type MyProfileClient,
  type MyProfileUpdate,
  type UpdateMyProfileClient,
} from './src/my-profile.ts';
export type {
  BookingCancelled,
  BookingStatus,
  CancelTerms,
  DriverCancelReason,
  MyTrip,
  TripCancelled,
  TripChange,
  TripChangeAcknowledged,
  TripChangeField,
  TripSeries,
  TripUpdated,
  WeeklySeat,
} from '@cousj/schemas';
export { DRIVER_CANCEL_REASONS } from '@cousj/schemas';
export {
  acknowledgeTripChange,
  cancelBooking,
  cancelTrip,
  endTripSeries,
  getCancelTerms,
  getWeeklySeat,
  getLastTripChange,
  getTripCarId,
  getTripSeries,
  updateTripSeries,
  listMyTrips,
  removePassenger,
  updateTrip,
  type CancelTripInput,
  type RemovePassengerInput,
  type SeriesPatch,
  type MyTripsClient,
  type MyTripsRole,
  type TripPatch,
  type UpdateTripInput,
} from './src/my-trips.ts';
// B37 part 4: the weekly seat (read and end; the weekly cancel is the app thread's).
export type {
  SeriesBooking,
  SeriesBookingEnded,
  SeriesBookingMember,
  SeriesBookingStatus,
  SeriesBookingWeek,
} from '@cousj/schemas';
export {
  endSeriesBooking,
  getSeriesBooking,
  type SeriesBookingsClient,
} from './src/series-bookings.ts';
// B30: Home's read.
export type { DrivingOccurrence, Home, HomeOccurrence, RidingOccurrence } from '@cousj/schemas';
export { getHome, type HomeClient } from './src/home.ts';
// B38: the day actions.
export type {
  AtPickup,
  Boarded,
  NoShowOutcome,
  PickupCode,
  PickupCodeAnswer,
  PickupCodeState,
  TripStarted,
} from '@cousj/schemas';
export {
  getPickupCode,
  markAbsent,
  markBoarded,
  reportDriverNoShow,
  signalAtPickup,
  startTrip,
  submitPickupCode,
  type BookingEventInput,
  type SubmitPickupCodeInput,
  type TripDayClient,
} from './src/trip-day.ts';

// B38: the arrival calls.
export type { ArrivalConfirmed, ArrivalReport, LateStatus } from '@cousj/schemas';
export {
  confirmArrival,
  reportArrival,
  reportGeofenceArrival,
  type ArrivalEvidence,
  type ConfirmArrivalInput,
  type GeofenceArrivalInput,
  type ReportArrivalInput,
  type TripArrivalClient,
} from './src/trip-arrival.ts';
// B38: the incident calls (interrupt a trip, open and withdraw a contest).
export type {
  ContestOpened,
  ContestReasonCode,
  ContestSubject,
  ContestWithdrawn,
  InterruptReason,
  TripInterrupted,
} from '@cousj/schemas';
export { CONTEST_REASON_CODES, CONTEST_SUBJECTS, INTERRUPT_REASONS } from '@cousj/schemas';
export {
  interruptTrip,
  openContest,
  getTripContests,
  withdrawContest,
  type InterruptTripInput,
  type OpenContestInput,
  type TripIncidentClient,
} from './src/trip-incident.ts';
// B39: the report and block calls (file a report, the caller's reports, block and unblock a member, what a block
// would end, the blocked list).
export type {
  BlockEffect,
  BlockedUser,
  MyReport,
  ReportCreated,
  ReportTargetKind,
  UserBlocked,
  UserUnblocked,
} from '@cousj/schemas';
export { REPORT_TARGET_KINDS } from '@cousj/schemas';
export {
  blockUser,
  createReport,
  getBlockEffects,
  listBlockedUsers,
  listMyReports,
  unblockUser,
  type BlockUserInput,
  type CreateReportInput,
  type SafetyClient,
} from './src/safety.ts';
// B57: the car calls (M46, M47).
export type {
  TripVehicle,
  Vehicle,
  VehicleCategory,
  VehicleColour,
  VehicleModelOption,
} from '@cousj/schemas';
export { VEHICLE_CATEGORIES, VEHICLE_COLOURS, VEHICLE_PLATE } from '@cousj/schemas';
export {
  deleteVehicle,
  getTripVehicle,
  listMyVehicles,
  searchVehicleModels,
  upsertVehicle,
  type UpsertVehicleInput,
  type TripVehicleClient,
  type VehicleClient,
} from './src/vehicles.ts';
// B38: the trip day's two reads (the driver's stops left, M40's wrap-up).
export type {
  NavigationStop,
  NavigationStopKind,
  NavigationStops,
  TripWrapUp,
  WrapUpBooking,
  WrapUpRider,
} from '@cousj/schemas';
export {
  getNavigationStops,
  getTripWrapUp,
  type TripDayReadsClient,
} from './src/trip-day-reads.ts';
// B42: the console's contest reads (the queue, one contest) and its decision.
export type {
  DisputeDetail,
  DisputeMember,
  DisputePage,
  DisputePendingMark,
  DisputeResolution,
  DisputeRow,
  DisputeTimelineEvent,
} from '@cousj/schemas';
export {
  adminGetDispute,
  adminListDisputes,
  adminResolveDispute,
  type DisputeFilter,
  type DisputeGetClient,
  type DisputeListClient,
  type DisputeListInput,
  type DisputeMarkDecision,
  type DisputeResolutionInput,
  type DisputeResolveClient,
} from './src/admin-disputes.ts';
// B40: the console's sanction calls (member search, preview, warn or suspend, lift).
export type {
  SanctionAction,
  SanctionApplied,
  SanctionHit,
  SanctionLifted,
  SanctionMember,
  SanctionPreview,
  SanctionReasonCode,
  SanctionSearch,
} from '@cousj/schemas';
export { SANCTION_ACTIONS, SANCTION_REASON_CODES } from '@cousj/schemas';
export {
  adminApplySanction,
  adminGetMember,
  adminLiftSanction,
  adminPreviewSanction,
  adminSearchMembers,
  type ApplySanctionClient,
  type GetMemberClient,
  type LiftSanctionClient,
  type PreviewSanctionClient,
  type SanctionInput,
  type SearchMembersClient,
} from './src/admin-sanctions.ts';
// B46: the console's Overview counts.
export type { AdminOverview, OverviewCampus } from '@cousj/schemas';
export { adminOverview, type OverviewClient } from './src/admin-overview.ts';
export type { AdminStats, StatsCampus, StatsCell, StatsImpact } from '@cousj/schemas';
export { adminStats, type StatsClient } from './src/admin-stats.ts';
// B45: the console's settings registry (Rules and App settings pages).
export type { JsonValue, SettingRow, SettingSaved, SettingVersion } from '@cousj/schemas';
export {
  adminListSettings,
  adminSettingsHistory,
  adminUpdateSettings,
  type HistorySettingsClient,
  type ListSettingsClient,
  type SettingChange,
  type UpdateSettingsClient,
} from './src/admin-settings.ts';
// B87: the console's wallet kill switch.
export type { WalletSwitched } from '@cousj/schemas';
export { adminSetWalletEnabled, type SetWalletClient } from './src/admin-wallet.ts';
// B45: the console's faculties and legal text versions.
export type { AdminFaculty, AdminLegalVersion, FacultyKind } from '@cousj/schemas';
export {
  adminListFaculties,
  adminListLegalVersions,
  adminPublishLegal,
  adminUpsertFaculty,
  type FacultyFields,
  type ListFacultiesClient,
  type ListLegalClient,
  type PublishLegalClient,
  type UpsertFacultyClient,
  type PublishLegalInput,
} from './src/admin-reference.ts';
// C07: the console's Campuses and places calls.
export type { CampusRecord, CampusRow, GeoPoint, GeoPolygon, PlaceRow } from '@cousj/schemas';
export {
  adminListCampuses,
  adminListPlaces,
  adminSetPlaceActive,
  adminUpsertCampus,
  adminUpsertPlace,
  type CampusClient,
  type CampusFields,
  type ListPlacesInput,
  type PlaceFields,
  type AdminPlaceKind,
  type SetPlaceActiveInput,
  type UpsertCampusInput,
  type UpsertPlaceInput,
} from './src/admin-campuses.ts';
// C08 (B44): the console's calendar calls.
export type { HolidayRow, HolidaySaved } from '@cousj/schemas';
export {
  adminDeleteHoliday,
  adminListHolidays,
  adminPreviewHoliday,
  adminUpsertHoliday,
  type DeleteHolidayInput,
  type HolidayClient,
  type HolidayFields,
  type HolidayKind,
  type PreviewHolidayInput,
  type SaveHolidayInput,
} from './src/admin-holidays.ts';
// B69: the console's fuel price page.
export type { FuelDecision, FuelPrices, FuelRow } from '@cousj/schemas';
export {
  adminDecideFuelPrice,
  adminEnterFuelPrice,
  adminListFuelPrices,
  type DecideFuelClient,
  type EnterFuelClient,
  type FuelEntry,
  type ListFuelClient,
} from './src/admin-fuel.ts';
// B69: the console's electricity and exchange rate tabs.
export type { ElectricityPrices, FxRates, RateRecorded } from '@cousj/schemas';
export {
  adminListElectricityPrices,
  adminListFxRates,
  adminSetElectricityPrice,
  adminSetFxRate,
  type ElectricityEntry,
  type FxEntry,
  type ListRatesClient,
  type SetElectricityClient,
  type SetFxClient,
} from './src/admin-rates.ts';
// B69: the console's cost-share rules tab.
export type {
  PricingRules,
  PricingRulesBody,
  RulesPublished,
  SharePreview,
  ShareSample,
} from '@cousj/schemas';
export {
  adminGetPricingSettings,
  adminPreviewSeatShare,
  adminPublishPricingSettings,
  type GetPricingClient,
  type PreviewShareClient,
  type PublishPricingClient,
} from './src/admin-pricing.ts';
// B41: the console's Staff list.
export type { RoleGranted, RoleRevoked, StaffMember } from '@cousj/schemas';
export {
  adminGrantRole,
  adminListStaff,
  adminRevokeRole,
  type ListStaffClient,
  type RoleClient,
  type RoleInput,
} from './src/admin-staff.ts';
// B50: members who search unusually often.
export type { SearchFlags } from '@cousj/schemas';
export { adminListSearchFlags, type SearchFlagsClient } from './src/admin-search-flags.ts';
// B41: the console's Users search and detail.
export type { UserDetail, UserHit, UserSearch } from '@cousj/schemas';
export {
  adminGetUser,
  adminSearchUsers,
  type GetUserClient,
  type SearchUsersClient,
} from './src/admin-users.ts';
export { getEmergencySettings, getTripShareCard } from './src/emergency.ts';
// X4 ratings (B75): the rides still to rate, and one rating.
export type {
  PendingRating,
  RatedRole,
  RatingSubmitted,
  RatingSummary,
  RatingTag,
} from '@cousj/schemas';
export { DRIVER_RATING_TAGS, PASSENGER_RATING_TAGS } from '@cousj/schemas';
export {
  getMyRatingSummary,
  listPendingRatings,
  submitRating,
  type RatingsClient,
  type SubmitRatingInput,
} from './src/ratings.ts';
export * from './src/impact.ts';
export * from './src/feature-flags.ts';
// B93 (X7): the per-type notification switches.
export {
  getNotificationPreferences,
  setNotificationPreferences,
  type NotificationPreferencesClient,
  type SaveNotificationPreferencesClient,
} from './src/notification-preferences.ts';
export type { NotificationPreferences } from '@cousj/schemas';
// B91: the saved rides.
export type { SavedSearch } from '@cousj/schemas';
export {
  deleteSavedSearch,
  listSavedSearches,
  saveSearch,
  type DeleteSavedSearchClient,
  type ListSavedSearchesClient,
  type SaveSearchClient,
  type SaveSearchInput,
} from './src/saved-searches.ts';
// B94: place-name search.
export { searchPlaces, type PlaceHit, type PlaceSearchClient } from './src/place-search.ts';
export * from './src/prices.ts';
export * from './src/wallet.ts';
export * from './src/admin-vehicle-reviews.ts';
// B58: the member's own profile photo and the link to one they may see (05 M45).
export {
  getPhotoLink,
  removePhoto,
  uploadPhoto,
  type PhotoFunctionClient,
  type AvatarLink,
  type PhotoOwner,
  type PhotoPart,
  type RemoveAvatarClient,
} from './src/photo.ts';
