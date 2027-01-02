// The semantic icon map of design 07 §4 (B05b): one name per meaning, its Material Design Icons glyph in the
// app (@expo/vector-icons' MaterialCommunityIcons, which Paper's icon props also use) and its Lucide glyph in
// the console (lucide-react, B18). Screens never name a glyph: <AppIcon name="tab.home" />. A new icon enters
// this map in the PR that first needs it.
//
// Left out, because they are drawings and not glyphs: `pin.liveCar` (DriverLiveMarker, §5.3) and
// `status.live` (the red live dot, §5.5). `rating` (X4) has two states so far, `rating.on` and `rating.off` (M48's
// stars); the half star joins with M49's average.
//
// The MDI names are checked against @expo/vector-icons' glyph map by apps/mobile/src/ui/icons.test.ts, and the
// Lucide names against lucide-react's glyph names by apps/console/src/lib/icons.test.ts (B18b; the six that
// 07 §4 marked [U] are among them).

export interface IconSpec {
  /** The MDI glyph in the app; null for a console-only icon. */
  readonly mdi: string | null;
  /** The MDI glyph when selected (the tab bar), where 07 §4 gives one. */
  readonly mdiSelected?: string;
  /** The Lucide glyph in the console; null for an app-only icon. */
  readonly lucide: string | null;
  /** Drawn mirrored in a right-to-left layout. */
  readonly mirrorInRtl: boolean;
}

export const icons = {
  'tab.home': { mdi: 'home-outline', mdiSelected: 'home', lucide: 'house', mirrorInRtl: false },
  'tab.trips': {
    mdi: 'calendar-outline',
    mdiSelected: 'calendar',
    lucide: 'calendar',
    mirrorInRtl: false,
  },
  'tab.requests': {
    mdi: 'inbox-outline',
    mdiSelected: 'inbox',
    lucide: 'inbox',
    mirrorInRtl: false,
  },
  'tab.chats': {
    mdi: 'message-text-outline',
    mdiSelected: 'message-text',
    lucide: 'message-square-text',
    mirrorInRtl: false,
  },
  'tab.profile': {
    mdi: 'account-circle-outline',
    mdiSelected: 'account-circle',
    lucide: 'circle-user',
    mirrorInRtl: false,
  },
  'action.find': { mdi: 'magnify', lucide: 'search', mirrorInRtl: false },
  // The buttons of the publish and find-passengers boards (issue 1418, publish-pin-11).
  'action.next': { mdi: 'arrow-right', lucide: null, mirrorInRtl: true },
  'action.confirmPoint': { mdi: 'map-marker-check-outline', lucide: null, mirrorInRtl: false },
  'action.publish': { mdi: 'check', lucide: null, mirrorInRtl: false },
  'action.findPassengers': { mdi: 'account-search-outline', lucide: null, mirrorInRtl: false },
  'action.invite': { mdi: 'account-plus', lucide: null, mirrorInRtl: false },
  'action.offer': { mdi: 'car-outline', mdiSelected: 'car', lucide: 'car', mirrorInRtl: false },
  inbox: { mdi: 'bell-outline', lucide: 'bell', mirrorInRtl: false },
  back: { mdi: 'arrow-left', lucide: 'arrow-left', mirrorInRtl: true },
  'direction.toCampus': { mdi: 'arrow-right', lucide: 'arrow-right', mirrorInRtl: true },
  'direction.fromCampus': { mdi: 'arrow-left', lucide: 'arrow-left', mirrorInRtl: true },
  campus: { mdi: 'school', lucide: 'school', mirrorInRtl: false },
  // M22's recent rows, and M23/M24's Post my request.
  history: { mdi: 'history', lucide: 'history', mirrorInRtl: false },
  // M24's day and time line.
  'calendar.time': { mdi: 'calendar-clock-outline', lucide: 'calendar-clock', mirrorInRtl: false },
  post: { mdi: 'map-marker-plus-outline', lucide: 'map-pin-plus', mirrorInRtl: false },
  // B94: the pin screen's search results (a town or village, not one spot) and the search field's clear.
  areaPlace: { mdi: 'city-variant-outline', lucide: 'building-2', mirrorInRtl: false },
  clearText: { mdi: 'close', lucide: 'x', mirrorInRtl: false },
  'pin.driver': { mdi: 'car', lucide: 'car', mirrorInRtl: false },
  'pin.mine': { mdi: 'account', lucide: 'user', mirrorInRtl: false },
  // M32's pickup row: the outline pin with a person.
  'pin.account': {
    mdi: 'map-marker-account-outline',
    lucide: 'map-pin-house',
    mirrorInRtl: false,
  },
  'pin.other': { mdi: 'account-clock-outline', lucide: 'user-round', mirrorInRtl: false },
  stops: { mdi: 'map-marker-path', lucide: 'route', mirrorInRtl: false },
  navigate: { mdi: 'navigation-variant-outline', lucide: 'navigation', mirrorInRtl: false },
  time: { mdi: 'clock-outline', lucide: 'clock', mirrorInRtl: false },
  attention: { mdi: 'bell-ring-outline', lucide: 'bell-ring', mirrorInRtl: false },
  noDocuments: { mdi: 'file-document-remove-outline', lucide: 'file-x', mirrorInRtl: false },
  date: { mdi: 'calendar-blank-outline', lucide: 'calendar', mirrorInRtl: false },
  spot: { mdi: 'map-marker-outline', lucide: 'map-pin', mirrorInRtl: false },
  recentPoint: { mdi: 'history', lucide: 'history', mirrorInRtl: false },
  tripPath: { mdi: 'map-marker-path', lucide: 'route', mirrorInRtl: false },
  car: { mdi: 'car-side', lucide: 'car', mirrorInRtl: false },
  usualDrive: { mdi: 'car-clock', lucide: null, mirrorInRtl: false },
  published: { mdi: 'check-circle', lucide: 'circle-check', mirrorInRtl: false },
  positionRing: { mdi: 'map-marker-radius-outline', lucide: 'map-pin', mirrorInRtl: false },
  passengers: { mdi: 'account-group-outline', lucide: 'users', mirrorInRtl: false },
  'promise.ok': { mdi: 'clock-check-outline', lucide: 'clock-check', mirrorInRtl: false },
  'promise.risk': { mdi: 'clock-alert-outline', lucide: 'clock-alert', mirrorInRtl: false },
  seats: { mdi: 'seat-passenger', lucide: 'armchair', mirrorInRtl: false },
  repeat: { mdi: 'repeat', lucide: 'repeat', mirrorInRtl: false },
  // M29's two lines on a request (issue 1418): the person's stop, and what it adds to the drive.
  'request.stop': { mdi: 'map-marker-account-outline', lucide: null, mirrorInRtl: false },
  'request.adds': { mdi: 'car-clock', lucide: null, mirrorInRtl: false },
  detour: { mdi: 'map-marker-distance', lucide: 'milestone', mirrorInRtl: false },
  note: { mdi: 'note-text-outline', lucide: 'notepad-text', mirrorInRtl: false },
  quickReply: { mdi: 'message-reply-text-outline', lucide: 'reply', mirrorInRtl: true },
  send: { mdi: 'send', lucide: 'send-horizontal', mirrorInRtl: true },
  // B35 part 3d: the read mark on my message (05 M42's "sent / read mark"), after `accept`'s single check.
  'message.read': { mdi: 'check-all', lucide: 'check-check', mirrorInRtl: false },
  report: { mdi: 'flag-outline', lucide: 'flag', mirrorInRtl: false },
  block: { mdi: 'cancel', lucide: 'ban', mirrorInRtl: false },
  privacy: { mdi: 'shield-lock-outline', lucide: 'shield', mirrorInRtl: false },
  emergency: { mdi: 'alert-octagon-outline', lucide: 'alert-octagon', mirrorInRtl: false },
  call: { mdi: 'phone', lucide: 'phone', mirrorInRtl: false },
  // M50's three services (S0-127: a red disc with the service's icon).
  'service.police': { mdi: 'police-badge-outline', lucide: null, mirrorInRtl: false },
  'service.redCross': { mdi: 'hospital-box-outline', lucide: null, mirrorInRtl: false },
  'service.civilDefence': { mdi: 'fire-truck', lucide: null, mirrorInRtl: false },
  share: { mdi: 'share-variant-outline', lucide: 'share-2', mirrorInRtl: false },
  locate: { mdi: 'crosshairs-gps', lucide: 'locate', mirrorInRtl: false },
  zoomIn: { mdi: 'plus', lucide: 'plus', mirrorInRtl: false },
  zoomOut: { mdi: 'minus', lucide: 'minus', mirrorInRtl: false },
  mapOff: { mdi: 'map-marker-off-outline', lucide: 'map-pin-off', mirrorInRtl: false },
  fitRoute: { mdi: 'fit-to-screen-outline', lucide: 'scan', mirrorInRtl: false },
  // The privacy pages' rows (the M58 and M59 boards, issue 1418).
  'privacy.kept': { mdi: 'database-eye-outline', lucide: null, mirrorInRtl: false },
  'consent.list': { mdi: 'check-decagram-outline', lucide: null, mirrorInRtl: false },
  'consent.charter': { mdi: 'handshake-outline', lucide: null, mirrorInRtl: false },
  'contact.email': { mdi: 'email-outline', lucide: null, mirrorInRtl: false },
  // B05b part 3 (app only): the route card's swap button (07 §5.2, S0-68) and the seat stepper's − and +.
  'route.swap': { mdi: 'swap-vertical', lucide: null, mirrorInRtl: false },
  'stepper.decrease': { mdi: 'minus', lucide: null, mirrorInRtl: false },
  'stepper.increase': { mdi: 'plus', lucide: null, mirrorInRtl: false },
  'sheet.more': { mdi: 'chevron-up', lucide: null, mirrorInRtl: false },
  'sheet.less': { mdi: 'chevron-down', lucide: null, mirrorInRtl: false },
  pickup: { mdi: 'map-marker', lucide: 'map-pin', mirrorInRtl: false },
  verified: { mdi: 'check-decagram', lucide: 'badge-check', mirrorInRtl: false },
  // Console only, beside the role totals of the Stats page (C14): no member role is shown in the app.
  'badge.student': { mdi: null, lucide: 'graduation-cap', mirrorInRtl: false },
  'badge.teacher': { mdi: null, lucide: 'presentation', mirrorInRtl: false },
  'badge.psg': { mdi: null, lucide: 'briefcase', mirrorInRtl: false },
  faculty: { mdi: 'school-outline', lucide: null, mirrorInRtl: false },
  usjAccount: { mdi: 'card-account-details-outline', lucide: 'id-card', mirrorInRtl: false },
  invite: { mdi: 'account-plus-outline', lucide: 'user-plus', mirrorInRtl: false },
  accept: { mdi: 'check', lucide: 'check', mirrorInRtl: false },
  decline: { mdi: 'close', lucide: 'x', mirrorInRtl: false },
  edit: { mdi: 'pencil-outline', lucide: 'pencil', mirrorInRtl: false },
  cancel: { mdi: 'close-circle-outline', lucide: 'circle-x', mirrorInRtl: false },
  delete: { mdi: 'delete-outline', lucide: 'trash-2', mirrorInRtl: false },
  bookmark: { mdi: 'bookmark-outline', lucide: 'bookmark', mirrorInRtl: false },
  absent: { mdi: 'account-off-outline', lucide: 'user-x', mirrorInRtl: false },
  arrived: { mdi: 'flag-checkered', lucide: 'flag', mirrorInRtl: false },
  'status.pending': { mdi: 'timer-sand', lucide: 'hourglass', mirrorInRtl: false },
  'status.expired': { mdi: 'timer-off-outline', lucide: 'timer-off', mirrorInRtl: false },
  'status.ok': { mdi: 'check-circle-outline', lucide: 'circle-check', mirrorInRtl: false },
  'status.error': { mdi: 'alert-circle-outline', lucide: 'circle-alert', mirrorInRtl: false },
  'status.warning': { mdi: 'alert-outline', lucide: 'triangle-alert', mirrorInRtl: false },
  language: { mdi: 'translate', lucide: 'languages', mirrorInRtl: false },
  document: { mdi: 'file-document-outline', lucide: 'file-text', mirrorInRtl: false },
  'status.info': { mdi: 'information-outline', lucide: 'info', mirrorInRtl: false },
  offline: { mdi: 'cloud-off-outline', lucide: 'cloud-off', mirrorInRtl: false },
  refresh: { mdi: 'refresh', lucide: 'refresh-cw', mirrorInRtl: false },
  settings: { mdi: 'cog-outline', lucide: 'settings', mirrorInRtl: false },
  help: { mdi: 'help-circle-outline', lucide: 'circle-help', mirrorInRtl: false },
  logout: { mdi: 'logout', lucide: 'log-out', mirrorInRtl: true },
  export: { mdi: 'download-outline', lucide: 'download', mirrorInRtl: false },
  signIn: { mdi: 'login-variant', lucide: 'log-in', mirrorInRtl: true },
  overflow: { mdi: 'dots-vertical', lucide: 'ellipsis-vertical', mirrorInRtl: false },
  'chevron.next': { mdi: 'chevron-right', lucide: 'chevron-right', mirrorInRtl: true },
  'chevron.expand': { mdi: 'chevron-down', lucide: 'chevron-down', mirrorInRtl: false },
  'field.dropdown': { mdi: 'menu-down', lucide: 'chevron-down', mirrorInRtl: false },
  live: { mdi: 'access-point', lucide: 'radio', mirrorInRtl: false },
  // The extras (X1, X3, X4, X6), behind their flags.
  'car.details': { mdi: 'car-info', lucide: 'car-front', mirrorInRtl: false },
  impact: { mdi: 'leaf', lucide: 'leaf', mirrorInRtl: false },
  'rating.on': { mdi: 'star', lucide: 'star', mirrorInRtl: false },
  'rating.off': { mdi: 'star-outline', lucide: 'star', mirrorInRtl: false },
  'tag.punctual': { mdi: 'clock-check-outline', lucide: null, mirrorInRtl: false },
  'tag.safeDriving': { mdi: 'steering', lucide: null, mirrorInRtl: false },
  'tag.friendly': { mdi: 'emoticon-happy-outline', lucide: null, mirrorInRtl: false },
  'tag.cleanCar': { mdi: 'car-wash', lucide: null, mirrorInRtl: false },
  lateCancel: { mdi: 'calendar-remove-outline', lucide: 'calendar-x', mirrorInRtl: false },
  wallet: { mdi: 'wallet-outline', lucide: 'wallet', mirrorInRtl: false },
  held: { mdi: 'lock-outline', lucide: 'lock', mirrorInRtl: false },
  released: { mdi: 'lock-open-variant-outline', lucide: 'lock-open', mirrorInRtl: false },
  refund: { mdi: 'cash-refund', lucide: 'undo-2', mirrorInRtl: false },
  withdraw: { mdi: 'bank-transfer-out', lucide: 'landmark', mirrorInRtl: false },
  testMode: { mdi: 'flask-outline', lucide: 'flask-conical', mirrorInRtl: false },
} as const satisfies Record<string, IconSpec>;

export type IconName = keyof typeof icons;

/** The names the app can draw: every name with an MDI glyph. */
export type AppIconName = {
  [K in IconName]: (typeof icons)[K]['mdi'] extends string ? K : never;
}[IconName];
