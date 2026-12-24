import manifest from "@/data/interior-balcony-units-v1/manifest.json";
import calibration from "@/data/interior-balcony-units-v1/minimap-points.json";
export { buildInteriorTourGraph, isUnitBalconyNode } from "@/lib/interior-balcony-graph";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import type { InteriorPanoMinimapConfig } from "@/components/tour/InteriorPanoWalkthrough";
import type { buildUnitInteriorPanoData } from "@/lib/unit-interior-pano-data";

type Point = { left: number; top: number };
type Anchor = Point & { entry: Point };
type Room = "Bedroom_Balcony" | "Living_Balcony" | "MasterBedroom_Balcony";
type Balcony = { room: string; label: string; folder: string; source: string };
const units = manifest.units as Record<string, Balcony[]>;
// Webapp media uses the existing signed Cloudflare asset pipeline. The manifest's
// publicBasePath is retained only for local generation and offline showroom assets.
export const UNIT_BALCONY_ASSET_BASE_PATH = "TULA/Panos/interior-balcony-units-v1/";
const plans = calibration.plans as Record<string, { imageR2Key: string; points: Record<string, Anchor> }>;

function project(node: ExteriorPanoNodeSource, map: InteriorPanoMinimapConfig): Point {
  const fixed = map.pointPositions?.[node.id];
  if (fixed) return fixed;
  const p = map.coordinateProjection;
  if (p) return { left: node.x*p.left.x + node.y*p.left.y + p.left.offset,
    top: node.x*p.top.x + node.y*p.top.y + p.top.offset };
  const b = map.worldBounds;
  return { left: (node.x-b.bottomLeft.x)/(b.topRight.x-b.bottomLeft.x)*100,
    top: (1-(node.y-b.bottomLeft.y)/(b.topRight.y-b.bottomLeft.y))*100 };
}

// Furnished interiors are representative designs, not unit-specific geometry.
// Bedroom/master slots share the representative bedroom balcony when the
// selected unit's odd/even layout has its balcony on the other bedroom.
function furnishedAnchor(bhk: string, room: Room): Anchor {
  if (bhk === "4bhk") {
    if (room === "Bedroom_Balcony") return { left: 41, top: 4, entry: { left: 41, top: 14 } };
    if (room === "MasterBedroom_Balcony") return { left: 17, top: 92, entry: { left: 40, top: 88 } };
    return { left: 13, top: 42, entry: { left: 37, top: 42 } };
  }
  if (bhk === "3-5bhk") return room === "Living_Balcony"
    ? { left: 42, top: 82, entry: { left: 42, top: 65 } }
    : { left: 90, top: 81, entry: { left: 87, top: 62 } };
  return room === "Living_Balcony"
    ? { left: 60.09, top: 22.37, entry: { left: 60.13, top: 45.78 } }
    : { left: 15.87, top: 23.43, entry: { left: 13.76, top: 36.66 } };
}

export function withUnitBalconies(
  data: ReturnType<typeof buildUnitInteriorPanoData>,
  unitLabel: string,
  planId: string,
  furnishedTour: string | null,
  furnishedMinimap?: InteriorPanoMinimapConfig,
) {
  const entries = units[unitLabel];
  if (!entries?.length) throw new Error("Missing balcony media for " + unitLabel);
  const registration = plans[planId];
  const image = data.minimap.image;
  if (!registration || !("signed" in image) ||
    !decodeURIComponent(image.src).endsWith(registration.imageR2Key)) {
    throw new Error("Balcony artwork registration mismatch: " + planId);
  }
  const labels = { ...data.labels };
  const additionalNavigationPairs: Array<[string, string]> = [...data.additionalNavigationPairs];
  const balconyYawOverrides: Array<[string, string, number]> = [];
  const buildMode = (nodes: ExteriorPanoNodeSource[], map: InteriorPanoMinimapConfig, furnished: boolean) => {
    const positions = { ...map.pointPositions };
    const balconyNodes = entries.map((entry, index): ExteriorPanoNodeSource => {
      const anchor = furnished ? furnishedAnchor(furnishedTour!, entry.room as Room) : registration.points[entry.room];
      if (!anchor) throw new Error("Missing balcony anchor: " + unitLabel + "/" + entry.room);
      const id = "unit_balcony_" + unitLabel + "_" + entry.room;
      positions[id] = { left: anchor.left, top: anchor.top };
      labels[id] = unitLabel + " · " + entry.label;
      const candidates = nodes.filter(node => !map.hiddenNodeIds?.includes(node.id) &&
        (!map.visibleNodeIds || map.visibleNodeIds.includes(node.id)));
      const distance = (node: ExteriorPanoNodeSource) => {
        const p = project(node, map);
        return Math.hypot((p.left-anchor.entry.left)*map.image.width, (p.top-anchor.entry.top)*map.image.height);
      };
      const parent = [...candidates].sort((a,b) => distance(a)-distance(b))[0];
      if (!parent) throw new Error("Missing balcony return node: " + id);
      let x: number, y: number;
      const p = map.coordinateProjection;
      if (p) {
        const det = p.left.x*p.top.y - p.left.y*p.top.x;
        if (Math.abs(det) < 1e-12) throw new Error("Non-invertible balcony registration: " + planId);
        const l = anchor.left-p.left.offset, t = anchor.top-p.top.offset;
        x = (l*p.top.y-p.left.y*t)/det;
        y = (p.left.x*t-l*p.top.x)/det;
      } else {
        const pp = project(parent, map);
        x = parent.x + (anchor.left-pp.left)*10;
        y = parent.y - (anchor.top-pp.top)*10;
      }
      additionalNavigationPairs.push([parent.id, id]);
      // New composites open looking outside (centre of the equirectangular
      // image). The explicit return direction is behind that initial view.
      if (!balconyYawOverrides.some(([from,to]) => from === id && to === parent.id))
        balconyYawOverrides.push([id, parent.id, 180]);
      return { id, x, y, z: parent.z, yaw: 0, pitch: 0, roll: 0, frame: 9000+index,
        image_filename: entry.folder.split("/").map(encodeURIComponent).join("/") + ".png" };
    });
    return { nodes: balconyNodes, minimap: { ...map, pointPositions: positions,
      visibleNodeIds: [...(map.visibleNodeIds ?? nodes.map(n => n.id)), ...balconyNodes.map(n => n.id)] } };
  };
  const bare = buildMode(data.config.bareShellNodes, data.minimap, false);
  const furnished = furnishedTour && furnishedMinimap
    ? buildMode(data.config.furnishedNodes, furnishedMinimap, true) : null;
  return {
    ...data, labels, additionalNavigationPairs, balconyYawOverrides,
    minimap: bare.minimap, furnishedMinimap: furnished?.minimap,
    config: { ...data.config, balconyPanoBasePath: UNIT_BALCONY_ASSET_BASE_PATH,
      bareShellBalconyNodes: bare.nodes, balconyNodes: furnished?.nodes ?? [] },
  };
}
