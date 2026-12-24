import exteriorNodes from "./Aira by Ranav - Final Assets Relinked - Optimized Instanced Landscape - Restored Forest Sizes_pano_walkthrough_data.json";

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
  { id: "entrance", name: "Main entrance", point: [1082, 465], frame: 0, yaw: -2.864, pitch: 3.0233, evidence: "cad-and-render" },
  { id: "clubhouse", name: "Clubhouse entrance", point: [901, 454], frame: 47, yaw: 147.8711, pitch: -6.2741, evidence: "cad-and-render" },
  { id: "security", name: "Security room", point: [1090, 523], frame: 3, yaw: -130, pitch: -5, evidence: "cad-and-render" },
  { id: "visitor-parking", name: "Visitor parking", point: [1001, 348], frame: 44, yaw: -90, pitch: -8, evidence: "cad-and-render" },
  { id: "basement-entry", name: "Basement entry ramp", point: [618, 254], frame: 38, yaw: -90, pitch: -8, evidence: "cad-and-render" },
  { id: "basement-exit", name: "Basement exit ramp", point: [917, 243], frame: 42, yaw: -90, pitch: -8, evidence: "cad-and-render" },
  { id: "play-area", name: "Children’s play area", point: [436, 675], frame: 26, yaw: -72, pitch: -10, evidence: "render-and-panorama" },
  { id: "court", name: "Multipurpose court", point: [960, 645], frame: 10, yaw: 55, pitch: -8, evidence: "render-and-panorama" },
  { id: "pergola", name: "Pergola seating", point: [1041, 588], frame: 7, yaw: -38.2052, pitch: -6.4155, evidence: "render-and-panorama" },
];

/** Camera positions, NOT POI centres, on the 1600px reference image.
 * The court/pergola layout differs between the plan render and the panoramas;
 * a single global affine fit puts court cameras outside the court. Register the
 * camera route by section instead. These remain visual, not survey positions.
 * Index is the zero-based exported frame. Repeated arrival views share an anchor.
 */
export const AIRA_EXTERIOR_CAMERA_POINTS: readonly (readonly [number, number])[] = [
  [1117, 477], [1082, 465], [1045, 454], [1004, 468], [972, 497],
  [971, 537], [961, 572], [956, 609], [979, 589], [1001, 574],
  [985, 609], [981, 628], [961, 647], [942, 663], [923, 632],
  [926, 586], [901, 601], [865, 613], [821, 616], [777, 617],
  [733, 618], [689, 618], [645, 618], [600, 618], [556, 616],
  [514, 610], [474, 602], [440, 589], [416, 560], [407, 521],
  [402, 481], [401, 440], [408, 400], [432, 366], [483, 346],
  [527, 337], [572, 327], [617, 318], [662, 309], [707, 300],
  [752, 290], [797, 281], [844, 276], [884, 298], [920, 325],
  [950, 360], [973, 401], [1004, 468], [1045, 454], [1082, 465],
  [1117, 477],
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
