// @cousj/schemas (design 09 §1, §2.6; B08b): the zod schemas and parsers for what the server sends back.
// Runtime-agnostic: no Node, React Native or Supabase import, so the app, the console and, later, the Edge
// Functions load the same code. Every parser takes `unknown`, answers a value instead of throwing, and puts
// nothing of a refused input in its answer: no token, no authorisation code, no server text.
export * from './src/account-state.ts';
export * from './src/auth-callback.ts';
export * from './src/campus-points.ts';
export * from './src/campuses.ts';
export * from './src/consents.ts';
export * from './src/account-deletion.ts';
export * from './src/privacy-summary.ts';
export * from './src/data-export.ts';
export * from './src/first-run-writes.ts';
export * from './src/push-tokens.ts';
export * from './src/inbox.ts';
export * from './src/eta-legs.ts';
export * from './src/live-ended.ts';
export * from './src/live-pos.ts';
export * from './src/live-session.ts';
export * from './src/live-watch.ts';
export * from './src/notification-created.ts';
export * from './src/roster-changed.ts';
export * from './src/legal-document.ts';
export * from './src/map-config.ts';
export * from './src/public-config.ts';
export * from './src/rpc-error.ts';
export * from './src/trip-quote.ts';
export * from './src/edit-quote.ts';
export * from './src/insert-quote.ts';
export * from './src/invite-quote.ts';
export * from './src/pin-quote.ts';
export * from './src/places.ts';
export * from './src/home-point.ts';
export * from './src/my-profile.ts';
export * from './src/profile-reads.ts';
export * from './src/search.ts';
export * from './src/trip.ts';
export * from './src/my-trips.ts';
export * from './src/series-bookings.ts';
export * from './src/passenger-trip.ts';
export * from './src/ride-request.ts';
export * from './src/ride-requests.ts';
export * from './src/my-passenger-requests.ts';
export * from './src/passenger-pins.ts';
export * from './src/pin-refine.ts';
export * from './src/trip-day.ts';
export * from './src/chat.ts';
export * from './src/trip-topic.ts';
export * from './src/home.ts';
export * from './src/staff-whoami.ts';
export * from './src/trip-arrival.ts';
export * from './src/trip-incident.ts';
// B75: the rides still to rate and a rating's answer.
export * from './src/ratings.ts';
export * from './src/trip-day-reads.ts';
export * from './src/safety.ts';
export * from './src/admin-audit.ts';
export * from './src/admin-campuses.ts';
export * from './src/admin-holidays.ts';
export * from './src/admin-reports.ts';
export * from './src/admin-disputes.ts';
export * from './src/admin-overview.ts';
export * from './src/admin-sanctions.ts';
export * from './src/admin-settings.ts';
// B45: the console's reference data.
export * from './src/admin-reference.ts';
export * from './src/admin-staff.ts';
export * from './src/admin-users.ts';
