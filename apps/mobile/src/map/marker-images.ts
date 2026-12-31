// The marker images the route map's layers name (07 §6.4 "Marker images"; B14b part E), registered on the map
// by RouteMap through MapLibre's `Images`. The PNGs are generated from SVG by tools/markers/markers.ts at @1x,
// @2x and @3x; Metro resolves the file for the phone's density and MapLibre gets its scale, so a marker is
// drawn at its size in dp. The numbered stops are pre-made too (a trip has at most four), with Material Design
// digits, and the chip behind the map's words. The cluster pins are not here yet (a later part).
import type { ImagesProps } from '@maplibre/maplibre-react-native';
import campus from '../../assets/map/markers/mk-campus.png';
import campusBlock from '../../assets/map/markers/mk-campus-block.png';
import pickup from '../../assets/map/markers/mk-pickup.png';
import start from '../../assets/map/markers/mk-start.png';
import stop1 from '../../assets/map/markers/mk-stop-1.png';
import stop2 from '../../assets/map/markers/mk-stop-2.png';
import stop3 from '../../assets/map/markers/mk-stop-3.png';
import stop4 from '../../assets/map/markers/mk-stop-4.png';
import myStop1 from '../../assets/map/markers/mk-stop-you-1.png';
import myStop2 from '../../assets/map/markers/mk-stop-you-2.png';
import myStop3 from '../../assets/map/markers/mk-stop-you-3.png';
import myStop4 from '../../assets/map/markers/mk-stop-you-4.png';
import request from '../../assets/map/markers/mk-request.png';
import chip from '../../assets/map/markers/mk-chip.png';
import other from '../../assets/map/markers/mk-other.png';
import cluster from '../../assets/map/markers/mk-cluster.png';
import { CHIP_IMAGE } from './chip-layers';
import { CLUSTER_IMAGE } from './cluster-layers';
import { OTHER_IMAGE } from './other-layers';
import { MARKER_IMAGE } from './route-layers';

/** One stable object, so the markers are uploaded once, not on each render. */
export const MARKER_IMAGES: ImagesProps['images'] = {
  [CHIP_IMAGE]: chip,
  [OTHER_IMAGE]: other,
  [CLUSTER_IMAGE]: cluster,
  [MARKER_IMAGE.request]: request,
  [MARKER_IMAGE.departure]: start,
  [MARKER_IMAGE.stop(1, false)]: stop1,
  [MARKER_IMAGE.stop(1, true)]: myStop1,
  [MARKER_IMAGE.stop(2, false)]: stop2,
  [MARKER_IMAGE.stop(2, true)]: myStop2,
  [MARKER_IMAGE.stop(3, false)]: stop3,
  [MARKER_IMAGE.stop(3, true)]: myStop3,
  [MARKER_IMAGE.stop(4, false)]: stop4,
  [MARKER_IMAGE.stop(4, true)]: myStop4,
  [MARKER_IMAGE.mine]: pickup,
  [MARKER_IMAGE.campus]: campus,
  [MARKER_IMAGE.campusBlock]: campusBlock,
};
