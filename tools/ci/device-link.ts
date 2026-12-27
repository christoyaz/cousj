// The emulator reaches the machine's Metro and local stack through `adb reverse`, set up once by the workflow. A device
// connection that drops and returns loses those forwards, and then every later flow starts an app that cannot load
// (run 52095653234 is read that way). Before each attempt the runner puts back what the run started with, and says
// when the app's dev server is gone, so such a run is not read as a fault of the app.
export type Forward = [remote: string, local: string];

export interface DeviceLink {
  /** `adb reverse --list`. */
  list: () => string;
  add: (remote: string, local: string) => boolean;
  /** Whether Metro answers on this machine. */
  metro: () => boolean;
  say: (line: string) => void;
}

export function forwardsOf(list: string): Forward[] {
  return list.split('\n').flatMap((line): Forward[] => {
    const [remote, local] = line.trim().split(/\s+/).slice(-2);
    return remote?.startsWith('tcp:') && local?.startsWith('tcp:') ? [[remote, local]] : [];
  });
}

export function baseline(forwards: readonly Forward[]): string {
  return forwards.length === 0
    ? 'adb lists no forward: none will be restored'
    : `adb forwards to restore if lost: ${forwards.map(([remote]) => remote).join(', ')}`;
}

export function healDevice(wanted: readonly Forward[], device: DeviceLink): boolean {
  const there = new Set(forwardsOf(device.list()).map(([remote]) => remote));
  let healthy = true;
  for (const [remote, local] of wanted) {
    if (there.has(remote)) continue;
    device.say(`the adb forward ${remote} was lost; putting it back`);
    if (!device.add(remote, local)) {
      device.say(`the adb forward ${remote} could not be put back`);
      healthy = false;
    }
  }
  if (wanted.some(([remote]) => remote === 'tcp:8081') && !device.metro()) {
    device.say('Metro, the app’s dev server, does not answer on port 8081');
    healthy = false;
  }
  return healthy;
}
