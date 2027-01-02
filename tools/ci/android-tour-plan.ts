// What the Android tour (android-tour.ts) walks: one walk per demo persona, each on fresh data, and each screen
// it photographs with the board of docs/design/screens it should look like. `board` is the file's name without
// `-android.png`; a screen with no Android board has none. A stop `from: 'home'` starts on Home; `from: 'here'`
// goes on from the stop before. UNVERIFIED until a run: selectors were read from the code and the flows.

export type Step =
  /** Open `cousj-dev://<path>`. */
  | { link: string }
  /** Tap the first node whose resource-id matches, scrolling down to it if needed. */
  | { tap: string }
  /** Tap the first node whose text or content-desc matches. */
  | { say: string }
  /** The same, but nothing happens when it is not there. */
  | { ifThere: string }
  /** Run a Maestro flow of e2e/maestro/common. */
  | { flow: string }
  | { back: true }
  /** Wait for a resource-id. */
  | { wait: string };

export interface Stop {
  /** The picture's name, unique in the tour. */
  name: string;
  board?: string;
  from: 'home' | 'here';
  steps: Step[];
  /** The resource-id that shows the screen is the one meant. */
  expect: string;
}

export interface Walk {
  persona: string;
  /** Photographed before signing in. */
  welcome?: Stop;
  stops: Stop[];
}

const tab = (id: string): Step => ({ tap: `tabs\\.${id}` });
const linked = (name: string, path: string, expect: string, board?: string): Stop => ({
  name,
  from: 'home',
  steps: [{ link: path }],
  expect,
  ...(board === undefined ? {} : { board }),
});

export const PLAN: Walk[] = [
  {
    persona: 'rana.nassar',
    welcome: {
      name: 'welcome',
      board: 'M02-default',
      from: 'here',
      steps: [],
      expect: 'welcome\\.signIn',
    },
    stops: [
      {
        name: 'home-at-rest',
        board: 'M11-at-rest',
        from: 'home',
        steps: [],
        expect: 'home\\.bell',
      },
      {
        name: 'where-to-campus',
        board: 'M22-choose-campus',
        from: 'here',
        steps: [{ tap: 'home\\.whereTo' }],
        expect: 'find\\.campus',
      },
      // The swap button says where a press leads: "from <campus>" while the trip is to it.
      {
        name: 'where-to-trip-from',
        board: 'M22-trip-step-from-campus',
        from: 'here',
        steps: [
          { tap: 'find\\.campus\\.CST' },
          { wait: 'find\\.route' },
          { ifThere: 'Swap the direction: from .*' },
        ],
        expect: 'find\\.route',
      },
      {
        name: 'where-to-trip',
        board: 'M22-trip-step-to-campus',
        from: 'here',
        steps: [{ ifThere: 'Swap the direction: to .*' }],
        expect: 'find\\.route',
      },
      {
        name: 'pin-picker',
        board: 'M17-half',
        from: 'here',
        steps: [
          { say: 'From · pickup point|From .*\\. Change the pickup point' },
          { wait: 'pin\\.action' },
          { ifThere: 'Not now' },
        ],
        expect: 'pin\\.action',
      },
      {
        name: 'results-peek',
        board: 'M23-peek',
        from: 'here',
        steps: [
          { tap: 'pin\\.action' },
          { wait: 'find\\.route' },
          { ifThere: 'Tomorrow' },
          { tap: 'find\\.action' },
        ],
        expect: 'results\\.list',
      },
      {
        name: 'results-half',
        board: 'M23-half',
        from: 'here',
        steps: [{ tap: 'results\\.sheet-handle' }],
        expect: 'results\\.list',
      },
      {
        name: 'post-request',
        board: 'M24-default',
        from: 'here',
        steps: [{ say: 'Post my request' }],
        expect: 'find\\.post\\.sheet',
      },
      {
        name: 'person-card',
        from: 'here',
        steps: [{ back: true }, { wait: 'results\\.list' }, { say: 'Karim Haddad.*' }],
        expect: 'person-card|trip\\.driver\\.sheet',
      },
      {
        name: 'block-sheet',
        board: 'M63-default',
        from: 'here',
        steps: [{ tap: 'person-block' }],
        expect: 'person-block.*|.*block.*sheet.*',
      },
      {
        name: 'trip-prospect-peek',
        board: 'M26-prospect-peek-stop-badge',
        from: 'here',
        // Out of the block sheet, then out of the card.
        steps: [{ back: true }, { back: true }],
        expect: 'trip\\.sheet',
      },
      {
        name: 'trip-prospect-half',
        board: 'M26-prospect-half',
        from: 'here',
        steps: [{ tap: 'trip\\.sheet-handle' }],
        expect: 'trip\\.sheet',
      },
      {
        name: 'trip-prospect-full',
        board: 'M26-prospect-full',
        from: 'here',
        steps: [{ tap: 'trip\\.sheet-handle' }],
        expect: 'trip\\.sheet',
      },
      {
        name: 'request-seat',
        board: 'M27-default',
        from: 'here',
        steps: [{ tap: 'trip\\.action.*' }],
        expect: 'trip\\.request\\.sheet',
      },
      {
        name: 'request-sent',
        board: 'M26-request-sent',
        from: 'here',
        steps: [{ tap: 'trip\\.request\\.submit' }, { ifThere: 'Not now' }],
        expect: 'trip\\.sheet',
      },
    ],
  },
  {
    persona: 'karim.haddad',
    stops: [
      { name: 'home-driver', from: 'home', steps: [], expect: 'home\\.bell' },
      {
        name: 'trips',
        board: 'M12-upcoming-and-past',
        from: 'home',
        steps: [tab('trips')],
        expect: 'trips\\.row\\..*',
      },
      {
        name: 'trip-driver-peek',
        from: 'here',
        steps: [{ tap: 'trips\\.row\\..*' }],
        expect: 'trip\\.driver\\.sheet.*',
      },
      {
        name: 'trip-driver-half',
        board: 'M26-driver-half',
        from: 'here',
        steps: [{ tap: '.*sheet-handle' }],
        expect: '.*sheet-handle',
      },
      {
        name: 'find-passengers',
        board: 'M28-peek',
        from: 'here',
        steps: [{ say: 'Find passengers.*' }],
        expect: 'find-passengers\\.(sheet|empty).*',
      },
      {
        name: 'trip-day-driver',
        board: 'M36-driver-peek',
        from: 'home',
        steps: [tab('trips'), { tap: 'trips\\.row\\..*' }, { say: '(Open )?[Tt]rip day.*' }],
        expect: 'tripday\\..*',
      },
      {
        name: 'navigate-chooser',
        board: 'M37-first-time',
        from: 'here',
        steps: [{ say: 'Navigate.*' }],
        expect: '.*navigate.*',
      },
      {
        name: 'requests-to-answer',
        board: 'M13-to-answer',
        from: 'home',
        steps: [tab('requests')],
        expect: 'requests',
      },
      {
        name: 'request-detail',
        board: 'M29-driver-request',
        from: 'here',
        steps: [{ say: 'Jad Tannous, Asks for a seat.*' }],
        expect: 'request-detail-header|request-sheet-handle',
      },
      linked('requests-history', 'requests?box=history', 'requests', 'M13-sent-and-history'),
      {
        name: 'chats',
        board: 'M14-default',
        from: 'home',
        steps: [tab('chats')],
        expect: 'chats',
      },
      {
        name: 'chat',
        board: 'M42-trip-day',
        from: 'here',
        steps: [{ say: 'Maya Khoury.*' }],
        expect: 'conversation-screen',
      },
      {
        name: 'publish-route',
        board: 'M16-to-campus',
        from: 'home',
        steps: [{ flow: 'tour-publish-route.yaml' }],
        expect: 'publish-route',
      },
      {
        name: 'publish-seats',
        board: 'M19-default',
        from: 'here',
        steps: [{ tap: 'publish-route-action.*' }],
        expect: 'publish-seats-action.*',
      },
      {
        name: 'publish-review',
        from: 'here',
        steps: [{ tap: 'publish-seats-action.*' }],
        expect: 'publish-review-action.*',
      },
      {
        name: 'published',
        board: 'M21-default',
        from: 'here',
        steps: [{ tap: 'publish-review-action.*' }, { ifThere: 'Not now' }],
        expect: 'published-body',
      },
      {
        name: 'profile',
        board: 'M15-default',
        from: 'home',
        steps: [tab('profile')],
        expect: 'profile',
      },
      linked('edit-profile', 'profile/edit', 'profile-edit.*', 'M44-default'),
      linked('inbox', 'notifications', 'inbox\\.list', 'M43-default'),
      linked('settings', 'settings', 'settings', 'M64-default'),
      linked('notification-settings', 'settings/notifications', 'settings-types.*', 'M65-default'),
      linked('about', 'settings/about', 'about-.*'),
      linked('help', 'help', 'help', 'M67-default'),
      linked('emergency', 'emergency', 'emergency', 'M50-default'),
      linked('charter', 'legal/charter', 'legal-document-body'),
      linked('privacy-notice', 'legal/privacy_notice', 'legal-document-body', 'M66-privacy-notice'),
      linked('privacy-centre', 'privacy', 'privacy-row-consents', 'M58-default'),
      linked('consents', 'privacy/consents', 'privacy-consent-charter', 'M59-default'),
      linked('what-we-keep', 'privacy/what-we-keep', 'privacy-kept.*'),
      linked('delete-account', 'privacy/delete', 'privacy-delete-.*'),
      linked('blocked', 'profile/blocked', 'blocked-members.*'),
      linked('my-reports', 'profile/reports', 'my-reports.*'),
      linked('my-ratings', 'profile/ratings', 'my-ratings', 'M49-default'),
      linked('my-cars', 'profile/vehicles', 'my-cars.*'),
      linked('impact', 'profile/impact', 'impact', 'M15b-default'),
      linked('saved-rides', 'saved-searches', 'saved-rides.*', 'M69-default'),
      linked('offline-card', 'offline-card', 'offline-card.*', 'M70-default'),
      linked('wallet', 'wallet', 'wallet', 'M51-default'),
    ],
  },
  {
    persona: 'maya.khoury',
    stops: [
      {
        name: 'home-booked',
        board: 'M11-next-ride-riding-today',
        from: 'home',
        steps: [],
        expect: 'home\\.bell',
      },
      {
        name: 'trips-passenger',
        from: 'home',
        steps: [tab('trips')],
        expect: 'trips\\.row\\..*',
      },
      {
        name: 'trip-booked',
        from: 'here',
        steps: [{ tap: 'trips\\.row\\..*' }],
        expect: 'trip\\.sheet.*',
      },
      {
        name: 'cancel-seat',
        board: 'M31-late-seat-cancel-core',
        from: 'here',
        steps: [{ tap: 'trip\\.cancelSeat' }],
        expect: 'trip\\.cancel\\..*',
      },
      { name: 'chats-passenger', from: 'home', steps: [tab('chats')], expect: 'chats' },
    ],
  },
  {
    persona: 'jad.tannous',
    stops: [
      {
        name: 'trips-empty',
        board: 'M12-empty',
        from: 'home',
        steps: [tab('trips')],
        expect: 'trips.*',
      },
      {
        name: 'chats-empty',
        board: 'M14-empty',
        from: 'home',
        steps: [tab('chats')],
        expect: 'chats.*',
      },
      linked('inbox-empty', 'notifications', 'inbox.*', 'M43-empty'),
    ],
  },
];

/** Why the tour has no step for a board. A board with neither a stop nor a line here is listed as "no step yet". */
export const NOT_WALKED: Record<string, string> = {
  'M01-splash': 'shows for under a second while the app starts',
  'M02-refused': 'needs a sign-in the server refuses (an account that is not USJ)',
  'M02-sign-in-cancelled': 'needs the browser closed in the middle of a sign-in',
  'M03-signing-in': 'passes in about a second between the browser and Home',
  'M06-nothing-ticked': 'the sign-in flow accepts the charter before the tour can look',
  'M06b-default': 'the sign-in flow fills it in before the tour can look',
  'M09-suspended': 'needs a suspended member; no demo persona is one',
  'M10-maintenance': 'needs a server setting switched to maintenance',
  'M10-update-required': 'needs a server setting that asks for a newer app',
  'M11-loading': 'a passing state',
  'M11-offline': 'needs the network cut',
  'M11-how-cousj-works-sheet': 'the sign-in flow closes it before the tour can look',
  'M12-loading': 'a passing state',
  'M12-offline': 'needs the network cut',
  'M12-error-nothing-loaded': 'needs the server to fail',
  'M43b-lock-screen': 'a push on the lock screen; the local stack sends none',
  'M45-photo-sheet': 'the photo screen is not built on main',
};
