// Which of @cousj/i18n's sentences the console's build carries: its own pages, the error sentences (06 §8.2), the
// settings' help (06 §11), the chat quick replies it shows as evidence, and the shared Sign out. The phone's other
// strings stay out of the console's bundle. vite.config.ts applies this; console-strings.test.ts holds it to the
// sources, so a key from another group fails there.
const GROUPS = ['console.', 'errors.', 'settings.', 'chat.quickReply.'];
const KEYS = new Set(['common.signOut']);

export function inConsole(key: string): boolean {
  return KEYS.has(key) || GROUPS.some((group) => key.startsWith(group));
}

export function consoleStrings(catalogue: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(catalogue).filter(([key]) => inConsole(key)));
}
