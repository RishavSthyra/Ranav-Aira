import { getExteriorTrailStop } from "./exteriorTrail";

export type ExteriorMinimapCoordinate = {
  x: number;
  y: number;
};

export type ExteriorMinimapLocation = {
  id: string;
  name: string;
  coordinate: ExteriorMinimapCoordinate;
  exteriorAmenityId?: string;
  startingPanoFrame: number;
  panoFrames: number[];
  viewYawOffsetDegrees?: number;
  /** Absolute viewer angles in degrees, from the development pano tool. */
  viewYawDegrees?: number;
  viewPitchDegrees?: number;
  /** One-based number displayed by the Exterior Trail counter, when supplied. */
  trailNumber?: number;
};

function trailLocation(id: string, name: string, trailNumber: number, viewYawDegrees?: number, viewPitchDegrees?: number): ExteriorMinimapLocation {
  const stop = getExteriorTrailStop(trailNumber);
  return { id, name, trailNumber, coordinate: stop.coordinate, exteriorAmenityId: id,
    startingPanoFrame: stop.frame, panoFrames: [stop.frame], viewYawDegrees, viewPitchDegrees };
}

// Bundled copy of https://cdn.sthyra.com/TULA/Images/Tula%20-%20Masterplan.avif
// Versioned URL avoids stale image caches. Artwork geometry and POI anchors are unchanged.
export const EXTERIOR_MINIMAP_IMAGE_URL = "/exterior-masterplan-2026-12.avif";

// Maps exterior render-world metres to the replacement 16:9 minimap.
export const EXTERIOR_MINIMAP_PROJECTION = {
  left: {
    x: 0.002544112514,
    y: 0.000672513718,
    offset: 0.493112438728,
  },
  top: {
    x: -0.00042922394,
    y: -0.004846913241,
    offset: 0.524160977532,
  },
} as const;

export const EXTERIOR_MINIMAP_IMAGE_LAYOUT = {
  width: 7680,
  height: 4320,
} as const;

// Showroom artwork anchors, manually matched against the 16:9 plan and pano
// previews. Values use a 1600 x 900 reference of the SAME artwork, not camera
// world coordinates. Keep destinations/angles independent from these anchors.
// Tree-covered gardens/walkways are visual estimates, not surveyed positions.
export const EXTERIOR_MINIMAP_ARTWORK_ANCHORS: Record<string, readonly [number, number]> = {
  pavilion: [1136, 320],
  "waterbody-and-bridge": [949, 354],
  "skating-ring": [979, 526],
  "feature-wall": [513, 273],
  "fruit-orchards": [285, 112],
  "sensory-garden": [651, 320],
  "arrival-plaza": [1238, 250],
  driveway: [1236, 564],
  "outdoor-gym": [374, 117],
  "box-cricket": [1283, 700],
  "paddle-tennis-court": [1233, 701],
  "tennis-court": [1179, 701],
  "multipurpose-court": [1264, 788],
  "sitting-area": [1197, 631],
  "kids-pool": [833, 359],
  "toilet-changing-room": [846, 397],
  "elevated-walkway": [397, 172],
  entrance: [1428, 310],
  clubhouse: [1343, 148],
  yoga: [334, 143],
  "sports-area": [1073, 643],
  "play-lawn": [1066, 374],
  amphitheater: [1014, 480],
  "kids-play-area": [1049, 555],
  "garden-walk": [964, 407],
  "swimming-pool": [790, 320],
  gazebo: [887, 343],
  "pool-bar-area": [742, 369],
  "pet-park": [552, 282],
  "fountain-and-mosaic-trees": [476, 100],
  "butterfly-garden": [711, 79],
};

// Image-anchored information and legend labels, without a guessed pano destination.
// Same roof anchor as the v2 artwork, scaled to the native 7680 x 4320 compass image.
export const EXTERIOR_MINIMAP_INFO_POINTS = [
  { id: "polyhouse", name: "Polyhouse", imagePoint: { x: 856.8, y: 446.4 } },
] as const;

// Pano node positions are exported in centimetres; minimap calibration and
// location coordinates are provided in metres.
export const EXTERIOR_PANO_WORLD_UNITS_PER_METRE = 100;

// This list is intentionally independent from the Amenities page and the
// project's full amenity catalogue. The pano fields drive both minimap and
// hamburger quick navigation; `exteriorAmenityId` only reuses existing card
// imagery and descriptive copy when available.
export const EXTERIOR_MINIMAP_LOCATIONS: ExteriorMinimapLocation[] = [
  // Keep stable IDs for saved selections; these are the corrected display names.
  trailLocation("pavilion", "Pergola with Seating", 142),
  trailLocation("waterbody-and-bridge", "Waterbody & Bridge", 99),
  trailLocation("skating-ring", "Skating Ring", 50),
  trailLocation("feature-wall", "Feature Wall", 170),
  trailLocation("fruit-orchards", "Fruit Orchard", 192),
  trailLocation("sensory-garden", "Sensory Garden", 163),
  trailLocation("arrival-plaza", "Arrival Plaza", 239, -173.1017, -13.0781),
  trailLocation("driveway", "Driveway", 126, -9.6637, -6.4642),
  trailLocation("outdoor-gym", "Outdoor Gym", 180, 27.1544, -10.4607),
  trailLocation("box-cricket", "Box Cricket", 25, 149.3427, -11.1774),
  trailLocation("paddle-tennis-court", "Paddle Tennis Court", 23, -121.7644, -10.3237),
  trailLocation("tennis-court", "Tennis Court", 21, 30.9036, -7.7369),
  trailLocation("multipurpose-court", "Multipurpose Court", 27, 9.8886, -5.6686),
  trailLocation("sitting-area", "Sitting Area", 16, 101.8025, -8.095),
  trailLocation("kids-pool", "Kids Pool", 68, 144.2032, -7.6264),
  trailLocation("toilet-changing-room", "Toilet and Changing Room", 68, -92.2917, -7.1642),
  trailLocation("elevated-walkway", "Elevated Walkway", 201, -165.8605, -14.1033),
  {
    id: "entrance",
    name: "Entrance",
    coordinate: { x: 151.16409, y: 3.07576 },
    exteriorAmenityId: "entrance",
    startingPanoFrame: 2,
    panoFrames: [2],
    viewYawOffsetDegrees: 240,
  },
  {
    id: "clubhouse",
    name: "Clubhouse",
    coordinate: { x: 105.616, y: 45.46 },
    exteriorAmenityId: "clubhouse",
    startingPanoFrame: 241,
    panoFrames: [241],
        viewYawOffsetDegrees: 35,
  },
    {
    id: "yoga",
    name: "Yoga",
    coordinate: { x:-129.806, y: 90.687 },
    exteriorAmenityId: "clubhouse",
    startingPanoFrame: 180,
    panoFrames: [180],
        viewYawOffsetDegrees: 135,
  },
  {
    id: "sports-area",
    name: "Sports Area",
    coordinate: { x: 131.898, y: -65.087 },
    startingPanoFrame: 25,
    panoFrames: [25],
  },
  {
    id: "play-lawn",
    name: "Play Lawn",
    coordinate: { x: 60.263, y: 21.173 },
    exteriorAmenityId: "play-lawn",
    startingPanoFrame: 106,
    panoFrames: [106],
  },
  {
    id: "amphitheater",
    name: "Amphitheater",
    coordinate: { x: 48.812, y: -3.737 },
    exteriorAmenityId: "amphitheater",
    startingPanoFrame: 53,
    panoFrames: [53],
    viewYawOffsetDegrees: 240,
  },
  {
    id: "kids-play-area",
    name: "Kids Play Area",
    coordinate: { x: 70.821, y: -21.415 },
    exteriorAmenityId: "children-park",
    startingPanoFrame: 47,
    panoFrames: [47],
    viewYawOffsetDegrees: 180,
  },
  {
    id: "garden-walk",
    name: "Garden Walk",
    coordinate: { x: 39.35738, y: 12.46738 },
    startingPanoFrame: 59,
    panoFrames: [59],
  },
  {
    id: "swimming-pool",
    name: "Swimming Pool",
    coordinate: { x: -7.8, y: 39.816 },
    exteriorAmenityId: "swimming-pool",
    startingPanoFrame: 75,
    panoFrames: [75],
  },
  {
    id: "gazebo",
    name: "Cafeteria Zone",
    coordinate: { x: 14.103, y: 35.588 },
    startingPanoFrame: 80,
    panoFrames: [80],
      viewYawOffsetDegrees: 240,
  },
  {
    id: "pool-bar-area",
    name: "Pool Bar Area",
    coordinate: { x: -17.066, y: 25.776 },
    startingPanoFrame: 70,
    panoFrames: [70],
        viewYawOffsetDegrees: 80,
  },
  {
    id: "pet-park",
    name: "Pet Park",
    coordinate: { x: -63.215, y: 50.936 },
    startingPanoFrame: 167,
    panoFrames: [167],
    viewYawOffsetDegrees: 280,
  },
  {
    id: "fountain-and-mosaic-trees",
    name: "Fountain and Mosaic Trees",
    coordinate: { x: -105.806, y: 93.687 },
    startingPanoFrame: 202,
    panoFrames: [202],
    viewYawOffsetDegrees: 150,
  },
  {
    id: "butterfly-garden",
    name: "Butterfly Garden",
    coordinate: { x: -43.754, y: 90.457 },
    exteriorAmenityId: "butterfly-garden",
    startingPanoFrame: 210,
    panoFrames: [210],
        viewYawOffsetDegrees: 300,
  },
];
