// The gallery flow (design 07 §11.6; B05b): every page of the developer gallery, shot from top to bottom, run by
// hand with the suite `gallery`. No run is made here: this pins what the flow says against the gallery's source.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse, parseAllDocuments } from 'yaml';
import { repoRoot } from '../checks/lib/repo.ts';
import { flowTimeoutMs, readFlows } from './maestro-run.ts';

const read = (path: string): string => readFileSync(join(repoRoot, path), 'utf8');
const flows = readFlows(join(repoRoot, 'e2e/maestro'));
const screen = read('apps/mobile/src/features/gallery/screens/GalleryScreen.tsx');
/** The gallery's own pages, in its order. */
const pages = [...(/const PAGES = \{([^}]*)\}/.exec(screen)?.[1] ?? '').matchAll(/(\w+):/g)].map(
  (m) => m[1] ?? '',
);

interface Repeat {
  times: number;
  while: { notVisible: { id: string } };
  commands: Record<string, unknown>[];
}
type Step = Record<string, unknown>;
const text = existsSync(join(repoRoot, 'e2e/maestro/gallery.yaml'))
  ? read('e2e/maestro/gallery.yaml')
  : '';
const steps = (parseAllDocuments(text)[1]?.toJS() ?? []) as Step[];
const shots = (list: Step[]): string[] =>
  list.flatMap((step) =>
    step['takeScreenshot'] !== undefined
      ? [step['takeScreenshot'] as string]
      : step['repeat'] !== undefined
        ? shots((step['repeat'] as Repeat).commands)
        : [],
  );

describe('the gallery flow', () => {
  it('runs by hand only, as the suite gallery: no other tag, so no core or nightly run takes it', () => {
    expect(flows.find((f) => f.file === 'gallery.yaml')?.tags).toEqual(['gallery']);
    expect(flows.filter((f) => f.tags.includes('gallery')).map((f) => f.file)).toEqual([
      'gallery.yaml',
    ]);
    expect((parse(read('e2e/maestro/config.yaml')) as { flows: string[] }).flows).toContain(
      'gallery.yaml',
    );
  });

  it('says which settings it fails at', () => {
    expect(text.split(/^appId:/m)[0]).toContain('at 2.0 it FAILED');
  });

  it('signs in as a member, then opens the gallery by its link', () => {
    expect(steps.slice(0, 3)).toEqual([
      { runFlow: 'common/start-dev-client.yaml' },
      { runFlow: 'common/sign-in.yaml' },
      { openLink: 'cousj-dev://gallery' },
    ]);
  });

  it('has the three pages of the gallery', () => {
    expect(pages).toEqual(['colours', 'type', 'components']);
  });

  it.each(pages)('shoots the %s page from its chip to its end', (page) => {
    const tap = steps.findIndex(
      (step) => (step['tapOn'] as { id?: string } | undefined)?.id === `gallery-page-${page}`,
    );
    expect(tap).toBeGreaterThan(-1);
    const at = steps.findIndex((step, i) => i > tap && step['repeat'] !== undefined);
    const repeat = steps[at]?.['repeat'] as Repeat;
    expect(repeat.while).toEqual({ notVisible: { id: 'gallery-end' } });
    expect(repeat.times).toBeGreaterThanOrEqual(60);
    expect(repeat.commands.some((c) => c['swipe'] !== undefined)).toBe(true);
    expect(shots([steps[at] as Step])).toEqual([`gallery-${page}-\${100 + output.shot}`]);
    // The loop also stops at its count: the end must then be on screen, and is shot.
    expect(steps.slice(at + 1, at + 3)).toEqual([
      { assertVisible: { id: 'gallery-end' } },
      { takeScreenshot: `gallery-${page}-end` },
    ]);
  });

  it('holds the looping samples still before it opens the components page', () => {
    const taps = steps.flatMap((step) => {
      const id = (step['tapOn'] as { id?: string } | undefined)?.id;
      return id === undefined ? [] : [id];
    });
    expect(taps).toEqual([
      'gallery-page-colours',
      'gallery-page-type',
      'gallery-still',
      'gallery-page-components',
    ]);
    expect(screen).toContain('testID="gallery-still"');
  });

  it('waits at most half a second for the screen to settle after each swipe', () => {
    const swipes = steps.flatMap((step) =>
      ((step['repeat'] as Repeat | undefined)?.commands ?? []).flatMap((c) =>
        c['swipe'] === undefined ? [] : [c['swipe'] as { waitToSettleTimeoutMs?: number }],
      ),
    );
    expect(swipes.map((s) => s.waitToSettleTimeoutMs)).toEqual([500, 500, 500]);
  });

  it('gives no two shots one name', () => {
    expect(new Set(shots(steps)).size).toBe(pages.length * 2);
  });

  it('has longer than the other flows, for a swipe and a shot per screenful', () => {
    expect(flowTimeoutMs('gallery.yaml')).toBe(1_500_000);
  });
});
