import threeHalf from "@/data/interior-furnished-v1/3-5bhk/tour.json";
import four from "@/data/interior-furnished-v1/4bhk/tour.json";
import type { InteriorDeveloperConfig } from "@/types/developer-config";
import type { buildUnitInteriorPanoData } from "@/lib/unit-interior-pano-data";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import assets from "@/data/unit-plan-assets.json";
import { resolveLatestUnitPlan } from "@/lib/unit-plan-assets";
import type { InteriorPanoMinimapConfig } from "@/components/tour/InteriorPanoWalkthrough";
import { getNavigationPairKey } from "@/lib/interior-navigation";
import headingOverrides from "@/data/interior-furnished-v1/render-heading-overrides.json";
import minimapCalibration from "@/data/interior-furnished-v1/minimap-points.json";
import bearingOverrides from "@/data/interior-furnished-v1/navigation-bearing-overrides.json";

export const FURNISHED_INTERIOR_TOURS = { "3-5bhk": threeHalf, "4bhk": four };
// Shared 3 BHK entrance shown in the approved furnished preview.
export const ORIGINAL_FURNISHED_ENTRANCE_NODE_ID = "spline_pano_03_F0018";
type FurnishedId = keyof typeof FURNISHED_INTERIOR_TOURS;

export function getFurnishedNodes(id: FurnishedId): ExteriorPanoNodeSource[] {
  const overrides: Record<string, number> = headingOverrides[id];
  return FURNISHED_INTERIOR_TOURS[id].panos.map(pano => {
    const yaw = overrides[pano.image_filename];
    if (yaw === undefined) return pano;
    const angle = yaw * Math.PI / 180;
    const x = Math.cos(angle), y = Math.sin(angle);
    const facing_axis = Math.abs(x) > Math.abs(y) ? (x > 0 ? "+X" : "-X") : (y > 0 ? "+Y" : "-Y");
    return { ...pano, yaw, facing_axis,
      forward_vector: { x, y, z: 0 }, right_vector: { x: -y, y: x, z: 0 },
      left_vector: { x: y, y: -x, z: 0 } };
  });
}

// Camera branches join the circulation route, not a nearby room through a wall.
// Values are [camera, local render index]. The original Max export is untouched.
const BRANCH_ENTRIES: Record<FurnishedId, Record<number, [number, number]>> = {
  "3-5bhk": { 2: [1, 1], 3: [1, 1], 4: [1, 1], 5: [1, 2] },
  "4bhk": { 2: [1, 1], 3: [1, 2], 4: [1, 3], 5: [1, 0], 6: [5, 1] },
};

// Fixed percentages of the ORIGINAL artwork, keyed by pano ID, never array index.
// Portrait display rotation is applied once by InteriorFloorPlanMinimap. Do not
// re-project these using route bounds: repeated export endpoints have different
// rendered room positions and therefore require separate reviewed anchors.
function getMinimapCalibration(id: FurnishedId) {
  return minimapCalibration[id] as {
    planKey: string;
    points: Record<string, { left: number; top: number; label: string }>;
  };
}

export function getFurnishedMinimap(id: FurnishedId): InteriorPanoMinimapConfig {
  const flat = id === "3-5bhk" ? "04" : "01";
  const asset = assets.assets.find(a => a.tower === "A" && a.flats.includes(flat) && a.floorRange === "First+Odd");
  if (!asset) throw new Error(`Missing representative furnished plan: ${id}`);
  const calibration = getMinimapCalibration(id);
  if (asset.r2Key !== calibration.planKey) throw new Error(`Furnished minimap artwork needs recalibration: ${id}`);
  const plan = resolveLatestUnitPlan("A", flat, asset.floorRange);
  if (!plan) throw new Error(`Missing representative plan URL: ${id}`);
  const nodes = FURNISHED_INTERIOR_TOURS[id].panos;
  const pointPositions = Object.fromEntries(nodes.map(node => {
    const point = calibration.points[node.id];
    if (!point) throw new Error(`Missing furnished minimap position: ${node.id}`);
    return [node.id, { left: point.left, top: point.top }];
  }));
  return {
    image: { signed: true, src: plan.image, width: asset.width, height: asset.height },
    worldBounds: { bottomLeft: { x: Math.min(...nodes.map(n => n.x)), y: Math.min(...nodes.map(n => n.y)) },
      topRight: { x: Math.max(...nodes.map(n => n.x)), y: Math.max(...nodes.map(n => n.y)) } },
    pointPositions,
    densePoints: true,
    visibleNodeIds: nodes.map(n => n.id),
  };
}

export function getFurnishedNavigationPairs(id: FurnishedId) {
  const panos = FURNISHED_INTERIOR_TOURS[id].panos;
  const pairs: Array<[string, string]> = [];
  for (const [index, pano] of panos.entries()) {
    const previous = panos[index - 1];
    if (!previous) continue;
    if (previous.camera === pano.camera) {
      pairs.push([previous.id, pano.id]);
    } else {
      // Connect the branch at its circulation-route entrance.
      const [camera, localFrame] = BRANCH_ENTRIES[id][pano.camera];
      const entry = panos.find(p => p.camera === camera && p.localFrame === localFrame);
      if (!entry) throw new Error(`Missing furnished branch entry: ${pano.id}`);
      pairs.push([entry.id, pano.id]);
    }
  }
  if (id === "4bhk") {
    // These renders sit on the shared hallway, not inside their camera's room.
    // Keep them on the circulation route so a closer doorway cannot hide the
    // farther corridor/bedroom target behind the same directional arrow.
    const replacements: Array<[string, string, string, string]> = [
      ["Pano_Spline_01_F0002", "Pano_Spline_01_F0003", "Pano_Spline_03_F0010", "Pano_Spline_04_F0013"],
      ["Pano_Spline_05_F0017", "Pano_Spline_05_F0018", "Pano_Spline_06_F0020", "Pano_Spline_05_F0018"],
    ];
    for (const [from, to, viaFrom, viaTo] of replacements) {
      const index = pairs.findIndex(([a, b]) => getNavigationPairKey(a,b) === getNavigationPairKey(from,to));
      if (index < 0) throw new Error(`Missing furnished corridor edge: ${from} -> ${to}`);
      pairs[index] = [viaFrom, viaTo];
    }
    // Camera 5 starts on the open living-room circulation path. It also joins
    // the living/puja junction directly, not only the foyer off to its side.
    // Without this edge, facing the visible dining corridor disables Forward.
    pairs.push(["Pano_Spline_05_F0016", "Pano_Spline_01_F0001"]);
  }
  return pairs;
}

export function getFurnishedNavigation(id: FurnishedId) {
  const panos = FURNISHED_INTERIOR_TOURS[id].panos;
  const headings = new Map(getFurnishedNodes(id).map(node => [node.id, node.yaw]));
  const pairs = getFurnishedNavigationPairs(id);
  const allowed = new Set(pairs.map(([a,b]) => getNavigationPairKey(a,b)));
  const blocked: Array<[string, string]> = [];
  for (let i = 0; i < panos.length; i++) for (let j = i + 1; j < panos.length; j++) {
    if (!allowed.has(getNavigationPairKey(panos[i].id, panos[j].id))) blocked.push([panos[i].id, panos[j].id]);
  }
  const reviewedBearings = id === "4bhk" ? bearingOverrides["4bhk"] : [];
  const yawOverrides: Array<[string, string, number]> = reviewedBearings.map(([from, to, yaw]) =>
    [String(from), String(to), Number(yaw)]);
  for (const [a, b] of pairs) {
    const from = panos.find(p => p.id === a)!, to = panos.find(p => p.id === b)!;
    if (Math.hypot(to.x-from.x, to.y-from.y) > 0.01) continue;
    // The export repeats some spline endpoints although the rendered images differ.
    // Give that explicit sequential edge the last non-zero spline tangent; never
    // let a zero-length vector masquerade as all four directions.
    const previous = panos.slice(0, panos.indexOf(from)).reverse().find(p =>
      p.camera === from.camera && Math.hypot(p.x-from.x, p.y-from.y) > 0.01);
    if (!previous) throw new Error(`Missing endpoint tangent: ${a}`);
    const heading = Math.atan2(from.y-previous.y, from.x-previous.x) * 180 / Math.PI;
    for (const [source, target, yaw] of [[a,b,heading-headings.get(a)!], [b,a,heading+180-headings.get(b)!]] as const) {
      if (!yawOverrides.some(([fromId,toId]) => fromId === source && toId === target))
        yawOverrides.push([source,target,yaw]);
    }
  }
  return { pairs, blocked, yawOverrides };
}

// Furnished sets are representative designs shared by BHK, never replacements
// for the canonical tower/stack/floor-specific bare-shell data.
export function withFurnishedInterior(
  bare: ReturnType<typeof buildUnitInteriorPanoData>,
  id: FurnishedId | null,
) {
  if (!id) return bare;
  const furnished = FURNISHED_INTERIOR_TOURS[id];
  const nodes = getFurnishedNodes(id);
  const labels = { ...bare.labels };
  const navigation = getFurnishedNavigation(id);
  const additionalNavigationPairs: Array<[string, string]> = [...bare.additionalNavigationPairs, ...navigation.pairs];
  for (const pano of furnished.panos) {
    labels[pano.id] = getMinimapCalibration(id).points[pano.id].label;
  }
  return {
    ...bare, labels, additionalNavigationPairs,
    blockedNavigationPairs: [...bare.blockedNavigationPairs, ...navigation.blocked],
    config: {
      ...bare.config,
      furnishedPanoBasePath: furnished.assetBasePath,
      furnishedNodes: nodes,
      furnishedInitialNodeId: nodes[0].id,
    },
  };
}

// Reuse only the original furnished tour. Never copy its bare-shell geometry,
// media keys or minimap onto another unit type.
export function withOriginalFurnishedInterior(
  bare: ReturnType<typeof buildUnitInteriorPanoData>,
  original: InteriorDeveloperConfig,
) {
  return {
    ...bare,
    config: {
      ...bare.config,
      furnishedPanoBasePath: original.furnishedPanoBasePath,
      furnishedNodes: original.furnishedNodes,
      furnishedInitialNodeId: ORIGINAL_FURNISHED_ENTRANCE_NODE_ID,
      balconyPanoBasePath: original.balconyPanoBasePath,
      balconyNodes: original.balconyNodes,
    },
  };
}
