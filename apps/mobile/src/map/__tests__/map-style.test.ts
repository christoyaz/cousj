// The bundled style names no host (07 §6.5): the app fills its three placeholders from the public config.
import style from '../../../assets/map/cousj-light.json';
import { type MapUrls, resolveMapStyle } from '../map-style';

const URLS: MapUrls = {
  tilesUrl: 'https://tiles.example.test/planet',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/liberty',
};

describe('resolveMapStyle', () => {
  it('fills the tiles, glyphs and sprite and leaves no placeholder', () => {
    const resolved = resolveMapStyle(style, URLS);
    expect(resolved.sources.openmaptiles).toMatchObject({ url: URLS.tilesUrl });
    expect(resolved.glyphs).toBe('https://tiles.example.test/fonts/{fontstack}/{range}.pbf');
    expect(resolved.sprite).toBe(URLS.spriteUrl);
    expect(JSON.stringify(resolved)).not.toContain('cousj-config://');
  });

  // `self` is our own tiles host (04 §4.1, 01 AR-6): the style must send the phone to no other one.
  it('with our own URLs, names no host but the configured one', () => {
    const resolved = resolveMapStyle(style, {
      ...URLS,
      tilesUrl: 'pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles',
    });
    // Every address in every string, an attribution's HTML and a protocol-relative one included.
    const hosts = (JSON.stringify(resolved).match(/\/\/[^/"'\\\s<>]+/g) ?? []).map((m) =>
      m.slice(2),
    );
    // `pmtiles://https:` is the tiles' scheme, not a host.
    const named = hosts.filter((host) => host !== 'https:');
    expect(named.length).toBeGreaterThanOrEqual(3);
    expect(new Set(named)).toEqual(new Set(['tiles.example.test']));
  });

  it('does not change the bundled style itself', () => {
    resolveMapStyle(style, URLS);
    expect(JSON.stringify(style)).toContain('cousj-config://map.tiles_url');
  });

  it('refuses a URL that is empty or not http(s), so the map never loads from a file or a script', () => {
    for (const bad of [
      '',
      'file:///sdcard/x',
      'javascript:alert(1)',
      'cousj-config://map.tiles_url',
    ]) {
      expect(() => resolveMapStyle(style, { ...URLS, tilesUrl: bad })).toThrow('map_config');
    }
    expect(() => resolveMapStyle(style, { ...URLS, spriteUrl: 'ftp://x.test/s' })).toThrow(
      'map_config',
    );
  });

  // Review round 1 (B14b): a URL is never spliced into the style's text, so a quote cannot add a key and a
  // `$` pattern is not expanded.
  it('refuses a URL that holds a quote, a backslash, a dollar or a space', () => {
    for (const bad of [
      'https://ok.test/x","url":"file:///data/local/tmp/evil.json',
      'https://ok.test/a\\b',
      'https://ok.test/s$`',
      'https://ok.test/a b',
    ]) {
      expect(() => resolveMapStyle(style, { ...URLS, tilesUrl: bad })).toThrow('map_config');
    }
  });

  // B14b part B: the self-hosted tiles are one PMTiles archive (04 §4.1, 01 §9.3), so `map.tiles_url` is
  // `pmtiles://https://tiles.<domain>/lebanon-<date>.pmtiles`; only the tiles may take that form.
  it('takes a pmtiles:// tiles URL over https, and only for the tiles', () => {
    const archive = 'pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles';
    const resolved = resolveMapStyle(style, { ...URLS, tilesUrl: archive });
    expect(resolved.sources.openmaptiles).toMatchObject({ url: archive });
    for (const bad of [
      'pmtiles://file:///sdcard/x.pmtiles',
      'pmtiles://javascript:alert(1)',
      'pmtiles://',
      'pmtiles://https://',
      'pmtiles://pmtiles://https://tiles.example.test/x.pmtiles',
    ]) {
      expect(() => resolveMapStyle(style, { ...URLS, tilesUrl: bad })).toThrow('map_config');
    }
    expect(() => resolveMapStyle(style, { ...URLS, glyphsUrl: archive })).toThrow('map_config');
    expect(() => resolveMapStyle(style, { ...URLS, spriteUrl: archive })).toThrow('map_config');
  });

  it('sets each URL as a value only, whatever it holds', () => {
    const resolved = resolveMapStyle(style, {
      ...URLS,
      spriteUrl: 'https://ok.test/sprites?v=1&x=2',
    });
    expect(resolved.sprite).toBe('https://ok.test/sprites?v=1&x=2');
    expect(Object.keys(resolved.sources)).toEqual(Object.keys(style.sources));
    expect(resolved.layers).toHaveLength(style.layers.length);
  });
});
