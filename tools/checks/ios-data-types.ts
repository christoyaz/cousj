// What the iOS privacy manifest declares, each type tied to the columns of docs/data-inventory.yaml it stands for
// (ADR 0006; Apple's collected-data keys, `NSPrivacyCollectedDataType…`). ios-data-types.test.ts fails when the
// manifest, this list and the inventory drift: every column the inventory says comes from a member or the
// identity provider is here, under a type or under NOT_A_DATA_TYPE with its reason. Every type is linked to the
// member, never used for tracking, and used to make the app work.

/** `table` → its columns, `public.` left out. */
type Columns = Record<string, string>;

const list = (tables: Columns): string[] =>
  Object.entries(tables).flatMap(([table, columns]) =>
    columns
      .split(' ')
      .map((column) => `${table.includes('.') ? table : `public.${table}`}.${column}`),
  );

export const IOS_DATA_TYPES: Record<string, string[]> = {
  Name: list({ profiles: 'first_name last_name' }),
  EmailAddress: list({ 'private.identity_links': 'email' }),
  UserID: list({ 'private.identity_links': 'provider issuer tid oid' }),
  // The push token and what the build that registered it is (B25).
  DeviceID: list({ push_tokens: 'token platform app_version' }),
  // The points a member places, their area labels, and the roads worked out from them. The live car's position is
  // passed to the booked passengers and never stored (08 L-2); it is precise location too.
  PreciseLocation: list({
    trips: 'home_pin home_label route_line',
    trip_stops: 'point label',
    trip_series: 'home_pin home_label route_line',
    passenger_requests: 'pin pin_label',
    ride_requests: 'pickup_point pickup_label',
    bookings: 'pickup_label',
    series_bookings: 'pickup_point pickup_label',
    'private.route_quotes': 'stops route_line',
    'private.route_cache': 'route_line distance_m duration_s legs',
    'private.home_points': 'location',
    saved_searches: 'pin point_label',
  }),
  EmailsOrTextMessages: list({ messages: 'body quick_reply_code' }),
  OtherUserContent: list({
    trips:
      'campus_id direction departure_at latest_arrival_at seats_total notes cancel_reason_code cancel_reason_text vehicle_id price_mode price_cap_minor instant_booking',
    trip_series:
      'campus_id direction weekdays local_departure_time local_latest_arrival_time seats_total notes starts_on ends_on skip_holidays paused_until vehicle_id price_mode price_cap_minor instant_booking',
    // The member's own cars, plate included (X1).
    vehicles: 'vehicle_model_id model_year colour plate is_default',
    trip_series_exceptions: 'local_date',
    trip_changes: 'fields',
    passenger_requests: 'campus_id direction local_date local_time note',
    ride_requests: 'trip_id scope note',
    bookings: 'cancel_reason_code cancel_reason_text',
    reliability_events: 'reason_text',
    disputes: 'reason_code note',
    reports: 'target_kind category note',
    ratings: 'stars tags',
    saved_searches: 'campus_id direction weekdays window_start window_end',
  }),
  // Faculty, home campus, the role badge, the declarations, consents, blocks and settings.
  OtherDataTypes: list({
    profiles: 'faculty_code home_campus_id badge',
    profile_private: 'locale accept_invites commute_counterfactual deletion_requested_at',
    attestations: 'user_id kind withdrawn_at',
    consents: 'purpose action',
    blocks: 'blocker_id blocked_id created_at',
    notifications: 'read_at',
    notification_preferences: 'requests trip_changes reminders messages saved_rides',
    arrival_events: 'evidence client_ts',
  }),
};

export const NOT_A_DATA_TYPE: Record<string, string> = {
  'private.idempotency_keys.key': 'a random retry key, deleted after its short life',
  'public.arrival_events.client_event_id': 'a random retry key of one button press',
  'public.messages.client_msg_id': 'a random retry key of one message',
};
