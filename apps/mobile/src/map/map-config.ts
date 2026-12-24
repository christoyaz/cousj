// The map's URLs from the public config (07 §6.5; 04 §4.1; 01 §9.3; B14b part C). `map.tiles_source` is read
// at launch through @cousj/api-client (getMapConfig, parsed by @cousj/schemas): `self` fills the bundled style
// from `map.tiles_url`, `map.glyphs_url` and `map.sprite_url`; `openfreemap`, the emergency fallback an admin
// can choose with no app update, uses OpenFreeMap's public set, the hosts the pinned Liberty style names
// (tools/map-style/liberty.upstream.json; no SLA, and the member's IP and map area reach OpenFreeMap: 01's
// row "OpenFreeMap public instance"). Anything else draws no map: an unset or malformed config never falls
// back to a third-party host on its own (01 AR-6). The answer is kept for the launch; a failed read is not
// kept, so the next map reads again. Nothing of the answer is logged.
import { useConnection } from '../lib/connection';
import { getMapConfig, type MapConfig, type PublicConfigClient } from '@cousj/api-client';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import type { MapUrls } from './map-style';

/** A read that hears nothing for 10 s is aborted (05 §4.4's `timeout`, as the boot's). */
export const MAP_CONFIG_TIMEOUT_MS = 10_000;

/** OpenFreeMap's public tiles, glyphs and sprite, as the pinned Liberty style names them. */
export const OPENFREEMAP_URLS: MapUrls = {
  tilesUrl: 'https://tiles.openfreemap.org/planet',
  glyphsUrl: 'https://tiles.openfreemap.org/fonts',
  spriteUrl: 'https://tiles.openfreemap.org/sprites/ofm_f384/ofm',
};

export function mapUrlsFor(config: MapConfig | null): MapUrls | null {
  if (config === null) return null;
  if (config.source === 'openfreemap') return OPENFREEMAP_URLS;
  return { tilesUrl: config.tilesUrl, glyphsUrl: config.glyphsUrl, spriteUrl: config.spriteUrl };
}

// The launch's read, shared by every map; dropped when it answers null so that the next map tries again.
let shared: Promise<MapConfig | null> | null = null;

async function readOnce(client: PublicConfigClient | undefined): Promise<MapConfig | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), MAP_CONFIG_TIMEOUT_MS);
  try {
    return await getMapConfig(client ?? getSupabase(), controller.signal);
  } catch {
    // A call that rejects (no network, the abort, no client): nothing of it is kept
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** The map config, read once per launch; null when the read failed (then read again next time). */
export function readMapConfig(client?: PublicConfigClient): Promise<MapConfig | null> {
  if (shared !== null) return shared;
  const read = readOnce(client).then((config) => {
    if (config === null && shared === read) shared = null;
    return config;
  });
  shared = read;
  return read;
}

/** Forgets the launch's read (tests). */
export function forgetMapConfig(): void {
  shared = null;
}

/**
 * The map's URLs: null while they are read, and when there is no usable config. Off, it reads nothing.
 * `onNone` runs once the read has answered with no usable config (the read failed or the source is not usable), so a
 * map can tell "none" from "still reading".
 */
export function useMapUrls(enabled = true, onNone?: () => void): MapUrls | null {
  const [urls, setUrls] = useState<MapUrls | null>(null);
  const none = useRef(onNone);
  useEffect(() => {
    none.current = onNone;
  });
  // A map that stays mounted (Home's) reads a failed config again when the connection changes. Offline it still
  // reads: a config already read is answered at once, and "none" is still said.
  const { offline } = useConnection();
  const missing = urls === null;
  useEffect(() => {
    if (!enabled || !missing) return;
    let live = true;
    void readMapConfig().then((config) => {
      if (!live) return;
      const next = mapUrlsFor(config);
      setUrls(next);
      if (next === null) none.current?.();
    });
    return () => {
      live = false;
    };
  }, [enabled, offline, missing]);
  return urls;
}
