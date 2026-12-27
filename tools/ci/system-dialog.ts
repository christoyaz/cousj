// An emulator's own "System UI isn't responding" dialog stays on screen until someone answers it, and every flow
// then fails behind it (run 52115219776, API 36). Before each attempt the runner taps its "Wait". Only that dialog:
// an app that is not responding is a fault of the run, and its dialog is never touched.
const APP_ID = 'app.cousj.dev';
const SYSTEM_UI = 'com.android.systemui';
const TAPS = 5;
const PAUSE_MS = 5000;
// Android shows the dialog of a process still hung again about 5 s after "Wait": gone means gone for longer.
const CLEAN_READS = 4;

export interface Screen {
  /** `adb shell dumpsys window windows`. */
  windows: () => string;
  /** The view tree of what is on screen, as `uiautomator dump` writes it. */
  tree: () => string;
  tap: (x: number, y: number) => void;
  pause: (ms: number) => void;
  say: (line: string) => void;
}

/** The processes with an "isn't responding" dialog up: Android titles its window with the process name. */
export const anrsOf = (windows: string): string[] => [
  ...new Set(
    [...windows.matchAll(/Application Not Responding: ([\w.:]+?)(?=[}\s]|$)/gm)].map(
      (m) => m[1] ?? '',
    ),
  ),
];

export const appHangs = (windows: string): boolean => anrsOf(windows).includes(APP_ID);

/** Whether `adb logcat -b events` holds an ANR of the app: the dialog can be gone again, this stays. */
export const anrLogged = (events: string): boolean =>
  new RegExp(`\\bam_anr\\b.*\\[\\d+,\\d+,${APP_ID.replaceAll('.', '\\.')},`).test(events);

export function waitButton(tree: string): [number, number] | null {
  const node = /<node[^>]*resource-id="android:id\/aerr_wait"[^>]*>/.exec(tree)?.[0] ?? '';
  const bounds = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
  if (bounds === null) return null;
  const [left, top, right, bottom] = bounds.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  return [Math.round((left + right) / 2), Math.round((top + bottom) / 2)];
}

export function closeSystemUiDialog(screen: Screen): 'none' | 'closed' | 'stuck' {
  const first = screen.windows();
  if (!anrsOf(first).includes(SYSTEM_UI) || appHangs(first)) return 'none';
  // An empty answer is adb failing, never a clean screen.
  const gone = (): boolean => {
    for (let read = 0; read < CLEAN_READS; read++) {
      screen.pause(PAUSE_MS);
      const windows = screen.windows();
      if (windows === '' || anrsOf(windows).length > 0) return false;
    }
    return true;
  };
  for (let tap = 0; tap < TAPS; tap++) {
    const windows = screen.windows();
    const at = appHangs(windows) ? null : waitButton(screen.tree());
    if (at !== null) screen.tap(...at);
    if (gone()) {
      screen.say('closed the emulator’s "System UI isn’t responding" dialog');
      return 'closed';
    }
  }
  screen.say('could not close the emulator’s "System UI isn’t responding" dialog');
  return 'stuck';
}
