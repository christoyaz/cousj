import { describe, expect, it } from 'vitest';
import { anrsOf, appHangs, closeSystemUiDialog, waitButton, type Screen } from './system-dialog.ts';

const anr = (process: string): string =>
  `  Window #3 Window{1a2b3c u0 Application Not Responding: ${process}}:\n` +
  `    mAttrs={(0,0) title=Application Not Responding: ${process}}\n`;
const HOME = '  Window #1 Window{9f u0 app.cousj.dev/app.cousj.dev.MainActivity}:\n';
const TREE =
  '<hierarchy><node resource-id="android:id/aerr_close" bounds="[84,1200][996,1326]" />' +
  '<node text="Wait" resource-id="android:id/aerr_wait" class="android.widget.Button" bounds="[84,1326][996,1452]" /></hierarchy>';

// `shown` is what each read of the windows answers in turn; the last one stays.
function screen(shown: string[], tree = TREE): Screen & { taps: string[]; said: string[] } {
  const taps: string[] = [];
  const said: string[] = [];
  return {
    taps,
    said,
    windows: () => (shown.length > 1 ? (shown.shift() ?? '') : (shown[0] ?? '')),
    tree: () => tree,
    tap: (x, y) => {
      taps.push(`${String(x)},${String(y)}`);
    },
    pause: () => undefined,
    say: (line) => said.push(line),
  };
}

// Run 52115219776 (27 Dec, API 36): the emulator's "System UI isn't responding" dialog covered all 35 flows.
describe('the emulator’s own "System UI isn’t responding" dialog', () => {
  it('reads which processes Android says are not responding', () => {
    expect(anrsOf(HOME)).toEqual([]);
    expect(anrsOf(HOME + anr('com.android.systemui'))).toEqual(['com.android.systemui']);
  });

  it('finds the middle of "Wait" by its Android id, not its words', () => {
    expect(waitButton(TREE)).toEqual([540, 1389]);
    expect(waitButton('<hierarchy />')).toBeNull();
  });

  it('touches nothing while no such dialog shows', () => {
    const device = screen([HOME]);
    expect(closeSystemUiDialog(device)).toBe('none');
    expect([device.taps, device.said]).toEqual([[], []]);
  });

  it('taps "Wait" until the dialog has gone, and says so', () => {
    const up = HOME + anr('com.android.systemui');
    const device = screen([up, up, HOME]);
    expect(closeSystemUiDialog(device)).toBe('closed');
    expect(device.taps).toEqual(['540,1389', '540,1389']);
    expect(device.said).toEqual(['closed the emulator’s "System UI isn’t responding" dialog']);
  });

  it('gives up after a few taps and says that it is still there', () => {
    const device = screen([anr('com.android.systemui')]);
    expect(closeSystemUiDialog(device)).toBe('stuck');
    expect(device.taps).toHaveLength(5);
    expect(device.said.at(-1)).toContain('could not close');
  });

  // An ANR of the app is a fault to see: its dialog is never tapped.
  it.each(['app.cousj.dev', 'com.android.chrome', 'system'])('leaves a dialog of %s alone', (p) => {
    const device = screen([anr(p)]);
    expect(closeSystemUiDialog(device)).toBe('none');
    expect(device.taps).toEqual([]);
  });

  it('taps nothing while the app hangs too, since the top dialog may be the app’s', () => {
    const device = screen([anr('com.android.systemui') + anr('app.cousj.dev')]);
    expect(closeSystemUiDialog(device)).toBe('none');
    expect(device.taps).toEqual([]);
  });

  it('tells an ANR of our app from every other one', () => {
    expect(appHangs(HOME + anr('app.cousj.dev'))).toBe(true);
    expect(appHangs(anr('com.android.systemui'))).toBe(false);
    expect(appHangs(HOME)).toBe(false);
  });
});
