// useChipImages (07 §6.4 "Chip images", "Caching"; B14b): draws the images a map's layers are about to name, one
// per id, and returns those whose files have arrived in the shape of MapLibre's `Images`. A caller switches a
// feature's icon to an id only once that id is in the result, so a marker is never blank. A draw that fails leaves
// its id out. The cache is one per port, shared by every map.
import { useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, PixelRatio, Platform, useWindowDimensions } from 'react-native';
import {
  chipScale,
  createChipImageCache,
  type ChipImageCache,
  type ChipImageSource,
  type ChipScale,
} from './chip-images';
import { NATIVE_CHIPS, type ChipPort, type ChipRequest, type NativeChipSpec } from './chip-render';

const caches = new WeakMap<ChipPort, ChipImageCache>();

function cacheOf(port: ChipPort): ChipImageCache {
  let cache = caches.get(port);
  if (cache === undefined) {
    cache = createChipImageCache({
      // The cache hands back the spec it was given, which is a NativeChipSpec.
      render: (spec) => port.render(spec as NativeChipSpec),
      remove: (uri) => port.remove(uri),
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    });
    caches.set(port, cache);
  }
  return cache;
}

/**
 * The scale every chip is drawn at. Bold Text is read on iOS only: Android's weight adjustment is applied by the
 * module, and a change of it restarts the activity.
 */
export function useChipScale(): ChipScale {
  const { fontScale } = useWindowDimensions();
  const [bold, setBold] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'ios') return undefined;
    let live = true;
    void AccessibilityInfo.isBoldTextEnabled().then((value) => {
      if (live) setBold(value);
    });
    const subscription = AccessibilityInfo.addEventListener('boldTextChanged', setBold);
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  const pixelRatio = PixelRatio.get();
  return useMemo(() => chipScale(fontScale, pixelRatio, bold), [fontScale, pixelRatio, bold]);
}

export function useChipImages(
  requests: readonly ChipRequest[],
  port: ChipPort | null = NATIVE_CHIPS,
): Readonly<Record<string, ChipImageSource>> {
  const [drawn, setDrawn] = useState(0);
  // The ids carry everything that is drawn, so they alone say whether there is new work.
  const key = requests.map((request) => request.id).join('\n');

  useEffect(() => {
    if (port === null) return undefined;
    let live = true;
    const cache = cacheOf(port);
    for (const { id, spec } of requests) {
      cache.ensure(id, spec).then(
        () => {
          if (live) setDrawn((count) => count + 1);
        },
        () => undefined,
      );
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for `requests`
  }, [key, port]);

  return useMemo(
    () => (port === null ? {} : cacheOf(port).images(key === '' ? [] : key.split('\n'))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `drawn` says a file has arrived
    [key, port, drawn],
  );
}
