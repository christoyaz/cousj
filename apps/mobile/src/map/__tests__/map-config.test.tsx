// The map's URLs from the public config (07 §6.5; 04 §4.1; B14b part C): `self` fills the bundled style from
// `map.tiles_url`, `map.glyphs_url` and `map.sprite_url`; `openfreemap` (the emergency fallback, no app
// update, 01 §9.3) uses OpenFreeMap's public set, the one the pinned Liberty style names; anything else draws
// no map (fails closed; an unset `self` never falls back to a third-party host on its own, 01 AR-6). The
// config is read once per launch, through @cousj/api-client, and a failed read is tried again at the next map.
import type { MapConfig, PublicConfigClient } from '@cousj/api-client';
import { act, renderHook } from '@testing-library/react-native';
import upstream from '../../../../../tools/map-style/liberty.upstream.json';
import {
  forgetMapConfig,
  MAP_CONFIG_TIMEOUT_MS,
  mapUrlsFor,
  OPENFREEMAP_URLS,
  readMapConfig,
  useMapUrls,
} from '../map-config';
import { resetConnection, setConnection } from '../../lib/connection';

const SELF: MapConfig = {
  source: 'self',
  tilesUrl: 'pmtiles://https://tiles.example.test/lebanon-20261214.pmtiles',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/ofm_f384/ofm',
};
const ROWS = {
  'map.tiles_source': 'self',
  'map.tiles_url': SELF.tilesUrl,
  'map.glyphs_url': SELF.glyphsUrl,
  'map.sprite_url': SELF.spriteUrl,
};

const mockRpc = jest.fn<Promise<{ data: unknown; error: unknown }>, [string, AbortSignal]>();
function mockClient(): PublicConfigClient {
  return { rpc: (name) => ({ abortSignal: (signal) => mockRpc(name, signal) }) };
}
jest.mock('../../lib/supabase', () => ({ getSupabase: () => mockClient() }));

const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });

beforeEach(() => {
  forgetMapConfig();
  mockRpc.mockReset();
});

describe('mapUrlsFor', () => {
  it('takes our own URLs with `self`', () => {
    expect(mapUrlsFor(SELF)).toEqual({
      tilesUrl: SELF.tilesUrl,
      glyphsUrl: SELF.glyphsUrl,
      spriteUrl: SELF.spriteUrl,
    });
  });

  it('takes the public OpenFreeMap set with `openfreemap`, the hosts the pinned Liberty style names', () => {
    expect(mapUrlsFor({ source: 'openfreemap' })).toEqual(OPENFREEMAP_URLS);
    expect(OPENFREEMAP_URLS.tilesUrl).toBe(upstream.sources.openmaptiles.url);
    expect(OPENFREEMAP_URLS.spriteUrl).toBe(upstream.sprite);
    expect(`${OPENFREEMAP_URLS.glyphsUrl}/{fontstack}/{range}.pbf`).toBe(upstream.glyphs);
  });

  it('is null without a config', () => {
    expect(mapUrlsFor(null)).toBeNull();
  });
});

describe('readMapConfig', () => {
  it('reads get_public_config() once per launch and shares the answer', async () => {
    mockRpc.mockResolvedValue({ data: ROWS, error: null });
    const [first, second] = await Promise.all([
      readMapConfig(mockClient()),
      readMapConfig(mockClient()),
    ]);
    expect(first).toEqual(SELF);
    expect(second).toEqual(SELF);
    expect(await readMapConfig(mockClient())).toEqual(SELF);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc.mock.calls[0]?.[0]).toBe('get_public_config');
  });

  it('keeps no failed read: a server error, a malformed answer or a rejected call is read again next time', async () => {
    mockRpc
      .mockResolvedValueOnce({ data: null, error: { code: '500' } })
      .mockResolvedValueOnce({ data: { 'map.tiles_source': 'mapbox' }, error: null })
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ data: ROWS, error: null });
    expect(await readMapConfig(mockClient())).toBeNull();
    expect(await readMapConfig(mockClient())).toBeNull();
    expect(await readMapConfig(mockClient())).toBeNull();
    expect(await readMapConfig(mockClient())).toEqual(SELF);
    expect(mockRpc).toHaveBeenCalledTimes(4);
  });

  it('aborts a read that hears nothing for 10 s and answers null', async () => {
    jest.useFakeTimers();
    try {
      let signal: AbortSignal | undefined;
      mockRpc.mockImplementation(
        (_name, given) =>
          new Promise((resolve) => {
            signal = given;
            given.addEventListener('abort', () => resolve({ data: null, error: { code: '20' } }));
          }),
      );
      const pending = readMapConfig(mockClient());
      jest.advanceTimersByTime(MAP_CONFIG_TIMEOUT_MS - 1);
      expect(signal?.aborted).toBe(false);
      jest.advanceTimersByTime(1);
      expect(signal?.aborted).toBe(true);
      expect(await pending).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('useMapUrls', () => {
  it('is null while the config is read, then the URLs', async () => {
    // The answer is held until the first render is checked (RNTL 14's render settles resolved promises)
    let answer: (value: { data: unknown; error: unknown }) => void = () => undefined;
    mockRpc.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => useMapUrls());
    expect(result.current).toBeNull();
    answer({ data: { ...ROWS, 'map.tiles_source': 'openfreemap' }, error: null });
    await settle();
    expect(result.current).toEqual(OPENFREEMAP_URLS);
  });

  it('reads nothing when it is off (a map given its URLs)', async () => {
    const { result } = await renderHook(() => useMapUrls(false));
    await settle();
    expect(result.current).toBeNull();
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it('says so once the read answered with no usable config, and not when it gave URLs', async () => {
    const onNone = jest.fn();
    let answer: (value: { data: unknown; error: unknown }) => void = () => undefined;
    mockRpc.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await renderHook(() => useMapUrls(true, onNone));
    expect(onNone).not.toHaveBeenCalled(); // still reading
    answer({ data: null, error: { code: '500' } });
    await settle();
    expect(result.current).toBeNull();
    expect(onNone).toHaveBeenCalledTimes(1);
    forgetMapConfig();
    const gave = jest.fn();
    mockRpc.mockResolvedValue({ data: ROWS, error: null });
    await renderHook(() => useMapUrls(true, gave));
    await settle();
    expect(gave).not.toHaveBeenCalled();
  });

  it('stays null when the read fails', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '500' } });
    const { result } = await renderHook(() => useMapUrls());
    await settle();
    expect(result.current).toBeNull();
  });
});

describe('useMapUrls, after a failed read', () => {
  afterEach(() => resetConnection());

  // Home is a tab and never mounts again: opened offline, it kept "Map unavailable" for the whole session.
  it('reads again when the connection comes back', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: '500' } });
    const { result } = await renderHook(() => useMapUrls());
    await settle();
    await act(() => setConnection({ offline: true }));
    mockRpc.mockResolvedValue({ data: ROWS, error: null });
    await act(() => setConnection({ offline: false }));
    await settle();
    expect(result.current).toEqual(mapUrlsFor(SELF));
  });

  it('gives a config already read to a map opened offline', async () => {
    mockRpc.mockResolvedValue({ data: ROWS, error: null });
    await readMapConfig();
    await act(() => setConnection({ offline: true }));
    const { result } = await renderHook(() => useMapUrls());
    await settle();
    expect(result.current).toEqual(mapUrlsFor(SELF));
  });

  it('says there is no map to one opened offline, and to one that goes offline while reading', async () => {
    let answer: (value: { data: unknown; error: unknown }) => void = () => undefined;
    mockRpc.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const during = jest.fn();
    await renderHook(() => useMapUrls(true, during));
    await act(() => setConnection({ offline: true }));
    answer({ data: null, error: { code: '500' } });
    await settle();
    expect(during).toHaveBeenCalled();
    mockRpc.mockResolvedValue({ data: null, error: { code: '500' } });
    const opened = jest.fn();
    await renderHook(() => useMapUrls(true, opened));
    await settle();
    expect(opened).toHaveBeenCalled();
  });
});
