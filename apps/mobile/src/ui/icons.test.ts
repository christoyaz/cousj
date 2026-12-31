// UI-6's check, rerun at B05 (07 §4): every MDI name of the semantic icon map exists in the glyph map of
// the @expo/vector-icons the app installs, so no AppIcon draws a blank. The Lucide half waits for the
// console, which installs lucide-react (B18).
import { icons } from '@cousj/design-tokens/icons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';

const glyphs = MaterialCommunityIcons.glyphMap as Record<string, number>;

/** Every MDI glyph name the map uses: the default and the selected one of each name. */
function mdiNames(): string[] {
  return Object.values(icons).flatMap((spec) => [
    ...(spec.mdi === null ? [] : [spec.mdi]),
    ...('mdiSelected' in spec ? [spec.mdiSelected] : []),
  ]);
}

describe('the semantic icon map (packages/design-tokens/icons.ts)', () => {
  it('names only MDI glyphs that @expo/vector-icons draws', () => {
    expect(mdiNames().length).toBeGreaterThan(70);
    expect(mdiNames().filter((name) => !(name in glyphs))).toEqual([]);
  });

  it('holds the rows of 07 §4 that the boards draw, with their glyphs', () => {
    expect(icons['tab.home']).toEqual({
      mdi: 'home-outline',
      mdiSelected: 'home',
      lucide: 'house',
      mirrorInRtl: false,
    });
    expect(icons['tab.requests']).toMatchObject({ mdi: 'inbox-outline', mdiSelected: 'inbox' });
    expect(icons.back).toEqual({ mdi: 'arrow-left', lucide: 'arrow-left', mirrorInRtl: true });
    expect(icons['sheet.more']).toEqual({ mdi: 'chevron-up', lucide: null, mirrorInRtl: false });
    expect(icons.verified).toMatchObject({ mdi: 'check-decagram', lucide: 'badge-check' });
  });

  it("holds the controls' glyphs of B05b part 3, app only (07 §5.2)", () => {
    expect(icons['route.swap']).toEqual({ mdi: 'swap-vertical', lucide: null, mirrorInRtl: false });
    expect(icons['stepper.decrease']).toEqual({ mdi: 'minus', lucide: null, mirrorInRtl: false });
    expect(icons['stepper.increase']).toEqual({ mdi: 'plus', lucide: null, mirrorInRtl: false });
  });

  it('gives the console-only role icons no app glyph (07 §4, S0-19, S0-37)', () => {
    for (const name of ['badge.student', 'badge.teacher', 'badge.psg'] as const) {
      expect(icons[name].mdi).toBeNull();
    }
  });

  it("marks for mirroring exactly the names 07 §4's last column marks", () => {
    const mirrored = Object.entries(icons)
      .filter(([, spec]) => spec.mirrorInRtl)
      .map(([name]) => name)
      .sort();
    expect(mirrored).toEqual(
      [
        'action.next',
        'back',
        'chevron.next',
        'direction.fromCampus',
        'direction.toCampus',
        'logout',
        'quickReply',
        'send',
        'signIn',
      ].sort(),
    );
  });
});
