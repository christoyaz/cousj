// Which registry groups the two pages show (design 06 §9.9, §9.10): the rules groups are the key prefixes of 06 §9.9,
// the same list admin_list_settings lets a moderator read; every other group belongs to the App settings page.
export const RULES_GROUPS: readonly string[] = [
  'cancel',
  'noshow',
  'contest',
  'request',
  'invite',
  'trip',
  'match',
  'chat',
  'reliability',
  'moderation',
  'late',
  'arrival',
  'release',
  'series',
];
