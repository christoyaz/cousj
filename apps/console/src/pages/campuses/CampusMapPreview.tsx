// C07's read-only map preview (design 06 §9.7, S0-138): the reference point and the outline (or the 300 m circle),
// redrawn as the fields change. No picking and no dragging. Where there are no tiles of our own, or the browser
// cannot draw, a sentence says so; the form and its OpenStreetMap link still work.
import { getMapConfig, type GeoPolygon } from '@cousj/api-client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useConsoleClient } from '../../api/client-context';
import type { Preview, PreviewLabels } from './maplibre';
import { campusShapes, previewUrls, type Position } from './preview';

export function CampusMapPreview({
  point,
  outline,
}: {
  /** null while the latitude or longitude is not usable. */
  point: Position | null;
  outline: GeoPolygon | null | undefined;
}) {
  const { t } = useTranslation();
  const client = useConsoleClient();
  const config = useQuery({
    queryKey: ['map-config'],
    queryFn: ({ signal }) => getMapConfig(client, signal),
    staleTime: Number.POSITIVE_INFINITY,
  });
  const urls = previewUrls(config.data ?? null);
  const container = useRef<HTMLDivElement>(null);
  const preview = useRef<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  const shapes = point === null ? null : campusShapes(point, outline);
  const latest = useRef(shapes);
  const drawn = JSON.stringify(shapes?.data);
  const labels = JSON.stringify({
    attribution: t('console.campuses.map.attribution'),
    title: t('console.campuses.map.title'),
    zoomIn: t('console.campuses.map.zoomIn'),
    zoomOut: t('console.campuses.map.zoomOut'),
  });
  const ready = shapes !== null && urls !== null && !failed;
  const address = urls === null ? '' : JSON.stringify(urls);

  useEffect(() => {
    latest.current = shapes;
  });

  useEffect(() => {
    if (!ready) return;
    let left = false;
    void import('./maplibre')
      .then(({ openPreview }) => {
        if (left || container.current === null || latest.current === null) return;
        preview.current = openPreview(
          container.current,
          JSON.parse(address) as NonNullable<typeof urls>,
          latest.current,
          JSON.parse(labels) as PreviewLabels,
        );
      })
      .catch(() => setFailed(true));
    return () => {
      left = true;
      preview.current?.close();
      preview.current = null;
    };
  }, [ready, address, labels]);

  useEffect(() => {
    if (latest.current === null) return;
    try {
      preview.current?.show(latest.current);
    } catch {
      // A drawing fault leaves the last view: it must never take the form and its edits with it.
    }
  }, [drawn]);

  let note: string | null = null;
  if (point === null) note = t('console.campuses.map.noPoint');
  else if (failed || (urls === null && !config.isPending))
    note = t('console.campuses.map.unavailable');
  else if (config.isPending) note = t('console.campuses.map.loading');

  return note === null ? (
    <div
      ref={container}
      role="region"
      aria-label={t('console.campuses.map.name')}
      className="h-[340px] w-full max-w-[340px] overflow-hidden rounded-lg border bg-card shadow-card [&_.maplibregl-ctrl-group_button]:size-12!"
    />
  ) : (
    // Not a live region: the page's status is what a save says.
    <p className="max-w-[340px] text-sm text-muted-foreground">{note}</p>
  );
}
