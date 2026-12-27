import { describe, expect, it } from 'vitest';
import { baseline, forwardsOf, healDevice, type DeviceLink } from './device-link.ts';

const LIST = 'UsbFfs tcp:8081 tcp:8081\n(reverse) tcp:54321 tcp:54321\n\n';

function link(
  listed: string,
  metro = true,
  adds = true,
): DeviceLink & { added: string[]; said: string[] } {
  const added: string[] = [];
  const said: string[] = [];
  return {
    added,
    said,
    list: () => listed,
    add: (remote, local) => {
      added.push(`${remote} ${local}`);
      return adds;
    },
    metro: () => metro,
    say: (line) => said.push(line),
  };
}

// Run 52095653234 (27 Dec): after one failed flow, every later one stopped before the app's first screen.
describe('the way from the device back to the machine', () => {
  const wanted = forwardsOf(LIST);

  it('reads the forwards the workflow set up', () => {
    expect(wanted).toEqual([
      ['tcp:8081', 'tcp:8081'],
      ['tcp:54321', 'tcp:54321'],
    ]);
  });

  it('does nothing and says nothing while they are all there and Metro answers', () => {
    const device = link(LIST);
    expect(healDevice(wanted, device)).toBe(true);
    expect([device.added, device.said]).toEqual([[], []]);
  });

  it('puts back a lost forward and says so', () => {
    const device = link('(reverse) tcp:54321 tcp:54321\n');
    expect(healDevice(wanted, device)).toBe(true);
    expect(device.added).toEqual(['tcp:8081 tcp:8081']);
    expect(device.said).toEqual(['the adb forward tcp:8081 was lost; putting it back']);
  });

  it('fails when a forward cannot be put back', () => {
    const device = link('', true, false);
    expect(healDevice(wanted, device)).toBe(false);
    expect(device.said).toContain('the adb forward tcp:8081 could not be put back');
  });

  it('says that Metro does not answer, so the failure that follows is not read as the app', () => {
    const device = link(LIST, false);
    expect(healDevice(wanted, device)).toBe(false);
    expect(device.said).toEqual(['Metro, the app’s dev server, does not answer on port 8081']);
  });

  it('asks nothing of Metro in a run that forwards no port to it', () => {
    const device = link('', false);
    expect(healDevice([], device)).toBe(true);
    expect(device.said).toEqual([]);
  });

  it('reads an emulator line, with either line ending', () => {
    expect(forwardsOf('host-19 tcp:8081 tcp:8081\r\n')).toEqual([['tcp:8081', 'tcp:8081']]);
  });

  // With nothing to compare to, every later check is silent: the log must not read as a healthy link.
  it('says at the start what it will restore, and when that is nothing', () => {
    expect(baseline(wanted)).toBe('adb forwards to restore if lost: tcp:8081, tcp:54321');
    expect(baseline([])).toBe('adb lists no forward: none will be restored');
  });
});
