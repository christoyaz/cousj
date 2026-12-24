// C07's read-only map preview (design 06 §9.7, S0-138): what it says while there is nothing to draw, and what it
// hands the map. The map library needs WebGL, so `./maplibre` is faked here (maplibre.test.ts covers it).
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeClient, ok, renderPage } from '../reports/testing';
import { CampusMapPreview } from './CampusMapPreview';
import type { openPreview } from './maplibre';

const map = vi.hoisted(() => ({ show: vi.fn(), close: vi.fn(), open: vi.fn() }));
vi.mock('./maplibre', () => ({ openPreview: map.open }));

const config = {
  'map.tiles_source': 'self',
  'map.tiles_url': 'pmtiles://https://tiles.example.test/l.pmtiles',
  'map.glyphs_url': 'https://tiles.example.test/fonts',
  'map.sprite_url': 'https://tiles.example.test/sprites/ofm',
};
const POINT: [number, number] = [35.56, 33.86];
const NAME = 'Map preview of the reference point and outline';
const MOVE = 'Move';

function show(rows: unknown, point: [number, number] | null = POINT) {
  map.open.mockReturnValue({ show: map.show, close: map.close });
  const { client, calls } = fakeClient(() => ok(rows));
  renderPage(
    client,
    [{ path: '/', element: <CampusMapPreview point={point} outline={null} /> }],
    '/',
  );
  return calls;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('the map preview', () => {
  it('opens one map with the configured tiles and the campus shapes', async () => {
    show(config);
    await waitFor(() => expect(map.open).toHaveBeenCalledTimes(1));
    const [container, urls, shapes] = (map.open.mock.calls[0] ?? []) as Parameters<
      typeof openPreview
    >;
    expect(container).toBe(screen.getByRole('region', { name: NAME }));
    expect(urls).toMatchObject({ tilesUrl: config['map.tiles_url'] });
    expect(shapes.data.features).toHaveLength(2);
  });

  it('asks for a latitude and longitude when there is no point, and opens no map', () => {
    show(config, null);
    expect(screen.getByText('Enter a latitude and longitude to see the map.')).toBeTruthy();
    expect(map.open).not.toHaveBeenCalled();
  });

  it.each([
    ['the config is not set', {}],
    ['the public fallback is chosen', { 'map.tiles_source': 'openfreemap' }],
  ])('says the map is not available when %s', async (_, rows) => {
    show(rows);
    expect(await screen.findByText('The map preview is not available here.')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(map.open).not.toHaveBeenCalled();
  });

  it('says so when the library cannot draw', async () => {
    map.open.mockImplementation(() => {
      throw new Error('no WebGL');
    });
    const { client } = fakeClient(() => ok(config));
    renderPage(
      client,
      [{ path: '/', element: <CampusMapPreview point={POINT} outline={null} /> }],
      '/',
    );
    expect(await screen.findByText('The map preview is not available here.')).toBeTruthy();
  });

  it('gives the map its words from the message files', async () => {
    show(config);
    await waitFor(() => expect(map.open).toHaveBeenCalled());
    expect(map.open.mock.calls[0]?.[3]).toEqual({
      attribution: '© OpenStreetMap contributors © OpenMapTiles',
      title: 'Map of the campus',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
    });
  });

  it('keeps the page alive when the library refuses a redraw', async () => {
    map.show.mockImplementation(() => {
      throw new Error('Invalid LngLat');
    });
    map.open.mockReturnValue({ show: map.show, close: map.close });
    function Moving() {
      const [point, setPoint] = useState(POINT);
      return (
        <>
          <button type="button" onClick={() => setPoint([35.6, 33.9])}>
            {MOVE}
          </button>
          <CampusMapPreview point={point} outline={null} />
        </>
      );
    }
    const { client } = fakeClient(() => ok(config));
    renderPage(client, [{ path: '/', element: <Moving /> }], '/');
    await waitFor(() => expect(map.open).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: MOVE }));
    expect(map.show).toHaveBeenCalled();
    expect(screen.getByRole('region', { name: NAME })).toBeTruthy();
  });

  it('closes the map when the page is left', async () => {
    show(config);
    await waitFor(() => expect(map.open).toHaveBeenCalled());
    cleanup();
    expect(map.close).toHaveBeenCalledTimes(1);
  });
});
