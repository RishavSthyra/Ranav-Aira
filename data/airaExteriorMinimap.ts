import exteriorNodes from "./Whitefield_5km_Landscape_2026_03_VantageFixed_pano_walkthrough_data.json";

/** Exterior only. The clubhouse keeps its own walkthrough UI and assets. */
export const AIRA_SITE_PLAN = {
  source: "https://cdn.sthyra.com/RANAV/AIRA/Images/Aira%20-%20Final%20Site%20Plan%20-%20Unlabelled%20-%208K.avif",
  image: "/aira-exterior-site-plan.webp",
  thumbnail: "/aira-exterior-site-plan-small.webp",
  width: 8192,
  height: 4034,
  referenceWidth: 1600,
  referenceHeight: 4034 / 8192 * 1600,
} as const;

export type AiraExteriorPoi = {
  id: string;
  name: string;
  /** Feature location in the 1600px-wide reference of the supplied artwork. */
  point: readonly [number, number];
  frame: number;
  yaw: number;
  pitch: number;
  evidence: "cad-and-render" | "render-and-panorama";
};

// CAD: Aira by Ranav_25112026_ABA_For Walkthrough team.dwg, site/ground-floor plans.
// The CAD is rotated relative to the artwork. These are visually registered
// feature centres, not survey coordinates. Landscape features absent from the
// CAD labels are identified separately from the supplied image and panoramas.
export const AIRA_EXTERIOR_POIS: readonly AiraExteriorPoi[] = [
  { id: "entrance", name: "Main entrance", point: [1082, 465], frame: 0, yaw: 0, pitch: 3.0233, evidence: "cad-and-render" },
  { id: "clubhouse", name: "Clubhouse entrance", point: [901, 454], frame: 2, yaw: 80, pitch: -6, evidence: "cad-and-render" },
  { id: "security", name: "Security room", point: [1090, 523], frame: 1, yaw: -90, pitch: -5, evidence: "cad-and-render" },
  { id: "visitor-parking", name: "Visitor parking", point: [1001, 348], frame: 23, yaw: -90, pitch: -8, evidence: "cad-and-render" },
  { id: "basement-entry", name: "Basement entry ramp", point: [618, 254], frame: 20, yaw: -150, pitch: -12, evidence: "cad-and-render" },
  { id: "basement-exit", name: "Basement exit ramp", point: [917, 243], frame: 22, yaw: -145, pitch: -12, evidence: "cad-and-render" },
  { id: "play-area", name: "Children’s play area", point: [436, 675], frame: 15, yaw: -72, pitch: -10, evidence: "render-and-panorama" },
  { id: "court", name: "Multipurpose court", point: [960, 645], frame: 8, yaw: 0, pitch: -8, evidence: "render-and-panorama" },
  { id: "pergola", name: "Pergola seating", point: [1041, 588], frame: 5, yaw: -38.2052, pitch: -6.4155, evidence: "render-and-panorama" },
];

/** Camera positions, NOT POI centres, on the 1600px reference image.
 * The court/pergola layout differs between the plan render and the panoramas;
 * a single global affine fit puts court cameras outside the court. Register the
 * camera route by section instead. These remain visual, not survey positions.
 * V3 is the same site route in a new coordinate system: rotate +82.7882 degrees
 * about frame 0 to register to the reviewed V1 route, then interpolate its
 * piecewise artwork anchors. This preserves court/driveway section registration.
 * These 28 points follow the NEW cameras, not the old frame indexes.
 */
export const AIRA_EXTERIOR_CAMERA_POINTS: readonly (readonly [number, number])[] = [
  [1117, 477], [1057, 458], [975, 494], [964, 563], [957, 602],
  [968, 599], [992, 580], [984, 613], [970, 639], [942, 662],
  [925, 596], [881, 608], [771, 617], [651, 618], [578, 617],
  [507, 609], [446, 591], [404, 497], [408, 401], [517, 339],
  [660, 309], [777, 285], [868, 289], [932, 338], [983, 423],
  [1031, 459], [1078, 464], [1117, 477],
];

/** Match the active camera's raw world position to its registered map anchor.
 * Both the circular follow-map and the expanded dot call this same function.
 */
export function projectAiraExteriorPosition(position: { x: number; y: number }) {
  let closest = exteriorNodes[0];
  let distance = Infinity;
  for (const node of exteriorNodes) {
    const candidate = (node.x - position.x) ** 2 + (node.y - position.y) ** 2;
    if (candidate < distance) { closest = node; distance = candidate; }
  }
  const point = AIRA_EXTERIOR_CAMERA_POINTS[closest.frame];
  return {
    x: point[0] / AIRA_SITE_PLAN.referenceWidth,
    y: point[1] / AIRA_SITE_PLAN.referenceHeight,
  };
}
