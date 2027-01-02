// What the Maestro selector check takes on trust: text that no source or string of ours holds. Each entry is one
// fixed piece with its reason; review a new one as you would a new exception. An entry nothing needs fails.
import type { Allow } from './maestro-selectors.ts';

const because = (why: string, ...values: string[]): Allow[] =>
  values.map((value) => ({ value, why }));

export const ALLOW: Allow[] = [
  ...because("Android's permission sheet, not the app's", 'While using the app', 'Allow', 'Deny'),
  ...because(
    "Android's time picker (common/set-time.yaml)",
    'OK',
    'Switch to text input mode',
    'input_hour',
    'input_minute',
  ),
  ...because(
    "the Expo development client's launcher and its first-run notice (common/start-dev-client.yaml)",
    'DEVELOPMENT SERVERS',
    'This is the developer menu.*',
  ),
  ...because("Chrome's first-run screens", 'Use without an account', 'No thanks'),
  ...because(
    "Keycloak's sign-in and sign-out pages",
    'Username or email',
    'Password',
    'Logout',
    'Do you want to log out?',
  ),
  ...because(
    'the display name of a fictitious persona of the seed',
    'Maya Khoury',
    'Elie Karam',
    'Karim Haddad',
    'Jad Tannous',
    'Léa Azar',
    'Léa',
    'Charbel Moussa',
    'Rami Kassab',
    'Rana Nassar',
    'Rita',
    'Christelle Saliba',
    'Omar',
  ),
  ...because(
    'a place of the seed, as the pin page names it',
    'Kaslik',
    'Zouk Mosbeh',
    'Jal el Dib',
  ),
  ...because(
    'a campus of the campuses table',
    'CST',
    'CSM Medical Sciences',
    'CSH Humanities',
    'CST Mar Roukoz',
    'Science and Technology',
    'find.campus.CST',
    'find.campus.CSM',
    'find.campus.CSH',
    'publish-campus.CST',
  ),
  ...because(
    'a car model of the vehicle_models table, as the pages name it (e1/photo-and-car.yaml)',
    'Kia Picanto',
    'White Kia Picanto',
    '· White',
  ),
  ...because(
    "a faculty row's testID, from the faculties table",
    'about-you-faculty-(?!loading|error|field|group|sheet|box).*',
  ),
  ...because(
    'a spoken line with a campus of the seed inside',
    'min · at CST',
    'Arrived at CST Mar Roukoz',
    'To CST',
    'From CST',
  ),
  ...because(
    'words that must never show (asserted as absent)',
    '(?i).*\\b(student|teacher|psg staff|moderator|admin)\\b.*',
    '(?i).*\\b(student|teacher|psg staff|moderator|admin|faculty)\\b.*',
    '(?i).*\\b(nudge|move the pin (up|down|left|right))\\b.*',
  ),
  ...because(
    "a sample's label in the developer gallery, which has no translation (sheets/gallery-loop.yaml)",
    'Show the confirm sheet',
    'Show the mandatory sheet',
    'Show the sheet',
    'Keep it',
    '.*one two three four five six seven eight nine ten one two three four five six seven eight nine ten.*',
  ),
  ...because('a text that never shows, used only to wait', 'wait-only-never-shown'),
  ...because(
    "the fixed pieces of the Google Maps link the e2e build shows under its ribbon (Navigate's googleMapsUrl in features/trip/navigate.ts; a URL, not app text)",
    'https://www.google.com/maps/dir/',
    'api=',
    '&destination=',
    '&travelmode=driving&dir_action=navigate&waypoints=',
  ),
];
