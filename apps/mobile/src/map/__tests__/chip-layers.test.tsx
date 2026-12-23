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
    expect(time.layout['text-radial-offset']).toEqual(['case', ['has', 'badge'], 2.1, 1.4]);
    const [feature] = chipFeatures([{ at: AT, text: 'by 07:55', badge: true }]).features;
    expect(feature?.properties).toEqual({ text: 'by 07:55', badge: true });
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
