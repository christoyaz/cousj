// The map's chips as text layers (07 §5.3, §6.4; B14b): the campus name under its pin and the time chips, in the
// map style's own Noto Sans on a white chip that stretches round the text.
import { tokens } from '@cousj/design-tokens';
import { campusChipLayer, chipFeatures, timeChipLayer } from '../chip-layers';

const AT = { lat: 33.8653, lng: 35.5632 };

describe('chipFeatures', () => {
  it('makes one point per chip, carrying its words', () => {
    expect(chipFeatures([{ at: AT, text: '07:41' }]).features).toEqual([
      {
        type: 'Feature',
        properties: { text: '07:41' },
        geometry: { type: 'Point', coordinates: [AT.lng, AT.lat] },
      },
    ]);
  });

  it('keeps accented and Arabic words as they are', () => {
    const texts = ['Hélène K. · 07:44', 'حرم العلوم · 07:55'];
    const drawn = chipFeatures(texts.map((text) => ({ at: AT, text })));
    expect(drawn.features.map((f) => f.properties.text)).toEqual(texts);
  });

  it('leaves out a chip with no words', () => {
    expect(chipFeatures([{ at: AT, text: '  ' }]).features).toEqual([]);
  });
});

describe('the chip layers', () => {
  const time = timeChipLayer(tokens.color.map, 1);

  it("moves a chip out past a request pin's wider badge", () => {
    expect(time.layout['text-radial-offset']).toEqual(['case', ['has', 'badge'], 2.5, 1.9]);
    const [feature] = chipFeatures([{ at: AT, text: 'by 07:55', badge: true }]).features;
    expect(feature?.properties).toEqual({ text: 'by 07:55', badge: true });
  });

  it('keeps the pill clear of what it names: a stop marker, a badge, the campus block', () => {
    // The visible pill starts 9 dp before the text (15 dp of fit padding, 6 dp of it the image's shadow margin).
    const [, , badge, stop] = time.layout['text-radial-offset'] as unknown as [
      string,
      unknown,
      number,
      number,
    ];
    expect(stop * 12 - 9).toBeGreaterThan(12); // my own stop's marker, 24 dp across (tools/markers)
    expect(badge * 12 - 9).toBeGreaterThan(18.5); // the selected request badge, 32 dp across and its 2.5 dp ring
    const campus = campusChipLayer(tokens.color.map, 1).layout;
    // Beside the pin, the padded chip (15 dp, 2 dp of collision padding) starts outside the 30 dp wide block.
    expect((campus['text-radial-offset'] as number) * 12 - 15 - 2).toBeGreaterThanOrEqual(15);
    expect(campus['text-variable-anchor']).toEqual(['top', 'left', 'right']);
    // The pin's block does not shrink with small text, so the name's distance from the pin must not either.
    const small = campusChipLayer(tokens.color.map, 0.85).layout;
    expect(
      (small['text-radial-offset'] as number) * small['text-size'] - 15 * 0.85 - 2,
    ).toBeGreaterThanOrEqual(15);
  });

  it('writes navy bold text on the stretched chip image, on whichever side has room', () => {
    expect(time.layout).toMatchObject({
      'text-field': ['get', 'text'],
      'text-font': ['Noto Sans Bold'],
      'text-size': 12,
      'icon-image': 'mk-chip',
      'icon-text-fit': 'both',
      'text-variable-anchor': ['left', 'right', 'bottom', 'top'],
    });
    expect(Object.values(time.paint)).toEqual([tokens.color.map.label]);
  });

  it('always draws a time chip, and lets a campus name give way (07 §6.4)', () => {
    expect(time.layout).toMatchObject({ 'text-allow-overlap': true, 'icon-allow-overlap': true });
    const campus = campusChipLayer(tokens.color.map, 1).layout;
    expect(campus).not.toHaveProperty('text-allow-overlap');
    expect(campus).not.toHaveProperty('icon-allow-overlap');
  });

  it('writes a campus by its short name, under the pins it names', () => {
    const campus = campusChipLayer(tokens.color.map, 1);
    expect(campus.layout).toMatchObject({
      'text-field': ['get', 'name'],
      'text-font': ['Noto Sans Regular'],
    });
  });

  it('follows the text size up to 1.5 times', () => {
    expect(timeChipLayer(tokens.color.map, 2).layout['text-size']).toBe(18);
  });
});
