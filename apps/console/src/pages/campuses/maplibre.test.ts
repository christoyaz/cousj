// What the C07 preview asks of MapLibre (design 06 §9.7, S0-138): no interaction but zoom, the attribution shown,
// the pmtiles protocol for our own archive, and a worker served from the console's own origin.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openPreview } from './maplibre';
import { campusShapes } from './preview';

const gl = vi.hoisted(() => {
  const handlers = new Map<string, () => void>();
  const source = { setData: vi.fn() };
  const state = { loaded: false };
  const map = {
    once: vi.fn((event: string, run: () => void) => handlers.set(event, run)),
    addControl: vi.fn(),
    getSource: vi.fn(() => (state.loaded ? source : undefined)),
    fitBounds: vi.fn(),
    remove: vi.fn(),
    keyboard: { disable: vi.fn() },
    touchZoomRotate: { disableRotation: vi.fn() },
    canvas: { tabIndex: 0 },
    getCanvas: vi.fn(() => map.canvas),
  };
  return {
    handlers,
    state,
    source,
    map,
    options: [] as Record<string, unknown>[],
    addProtocol: vi.fn(),
    setWorkerUrl: vi.fn(),
  };
});
vi.mock('maplibre-gl', () => ({
  Map: vi.fn(function (options: Record<string, unknown>) {
    gl.options.push(options);
    return gl.map;
  }),
  NavigationControl: vi.fn(),
  addProtocol: gl.addProtocol,
  setWorkerUrl: gl.setWorkerUrl,
}));
vi.mock('pmtiles', () => ({
  Protocol: vi.fn(function () {
    return { tile: vi.fn() };
  }),
}));
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: '/assets/w.js' }));

const urls = {
  tilesUrl: 'pmtiles://https://tiles.example.test/l.pmtiles',
  glyphsUrl: 'https://tiles.example.test/fonts',
  spriteUrl: 'https://tiles.example.test/sprites/ofm',
};
const first = campusShapes([35.56, 33.86], null);
const next = campusShapes([35.6, 33.9], null);
const labels = { attribution: '© test', title: 'Map', zoomIn: 'In', zoomOut: 'Out' };
const open = () => openPreview(document.createElement('div'), urls, first, labels);

beforeEach(() => {
  gl.options.length = 0;
  gl.state.loaded = false;
  gl.map.fitBounds.mockClear();
});

describe('the preview map', () => {
  it('is read-only apart from zoom, and shows the attribution', () => {
    open();
    expect(gl.options[0]).toMatchObject({
      dragPan: false,
      dragRotate: false,
      touchPitch: false,
      boxZoom: false,
      doubleClickZoom: false,
      scrollZoom: { around: 'center' },
      touchZoomRotate: { around: 'center' },
      locale: {
        'Map.Title': 'Map',
        'NavigationControl.ZoomIn': 'In',
        'NavigationControl.ZoomOut': 'Out',
      },
      attributionControl: { compact: false, customAttribution: '© test' },
    });
    expect(gl.map.keyboard.disable).toHaveBeenCalled();
    expect(gl.map.touchZoomRotate.disableRotation).toHaveBeenCalled();
    // The canvas takes no keys, so it is no tab stop.
    expect(gl.map.canvas.tabIndex).toBe(-1);
    expect(gl.setWorkerUrl).toHaveBeenCalledWith('/assets/w.js');
    expect(gl.addProtocol).toHaveBeenCalledWith('pmtiles', expect.any(Function));
  });

  it('carries the shapes in the style, so they draw even if the tiles fail', () => {
    open();
    const style = gl.options[0]?.['style'] as {
      sources: Record<string, unknown>;
      layers: { id: string }[];
    };
    expect(style.sources['campus']).toEqual({ type: 'geojson', data: first.data });
    expect(style.layers.slice(-3).map((layer) => layer.id)).toEqual([
      'campus-fill',
      'campus-line',
      'campus-point',
    ]);
  });

  it('redraws and reframes on a change, also one made before the style loaded', () => {
    const preview = open();
    preview.show(next);
    expect(gl.map.fitBounds).toHaveBeenLastCalledWith(next.bounds, expect.anything());
    gl.state.loaded = true;
    gl.handlers.get('styledata')?.();
    expect(gl.source.setData).toHaveBeenLastCalledWith(next.data);
    preview.show(first);
    expect(gl.source.setData).toHaveBeenLastCalledWith(first.data);
  });

  it('removes the map when closed', () => {
    open().close();
    expect(gl.map.remove).toHaveBeenCalled();
  });
});
