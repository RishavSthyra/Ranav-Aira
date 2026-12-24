import { getAiraBalconyPlanPoints } from "@/lib/aira-balcony-catalog";
import { AIRA_BALCONY_PANO_BASE_PATH } from "@/lib/aira-balcony-assets";
import type { buildAiraInteriorPanoData } from "@/lib/aira-interior-pano-data";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import type { InventoryApartment } from "@/types/inventory";

export function withAiraBalconies(data: ReturnType<typeof buildAiraInteriorPanoData>, apartment: InventoryApartment) {
  const entries = getAiraBalconyPlanPoints(apartment.flatNumber, apartment.specificationGroup ?? "");
  const positions = { ...data.minimap.pointPositions }, labels = { ...data.labels };
  const defaultViews = { ...data.doorwayNavigation.defaultViews };
  const nodes = entries.map((entry): ExteriorPanoNodeSource => {
    positions[entry.id] = { left: entry.left, top: entry.top };
    labels[entry.id] = entry.label;
    defaultViews[entry.id] = { yaw: 0, pitch: 0 };
    // Display-only plan positions: never infer walk-through-wall links from them.
    // The shared balcony graph isolates these cameras; plan clicks are explicit.
    return { id: entry.id, panoId: entry.panoId, image_filename: entry.file,
      x: entry.left, y: -entry.top, z: apartment.floor, yaw: 0, pitch: 0, roll: 0,
      frame: 9000 + Number(entry.camera) };
  });
  return { ...data, labels, balconyEntries: entries,
    config: { ...data.config, balconyPanoBasePath: AIRA_BALCONY_PANO_BASE_PATH, balconyNodes: nodes },
    minimap: { ...data.minimap, pointPositions: positions,
      visibleNodeIds: [...(data.minimap.visibleNodeIds ?? []), ...nodes.map(node => node.id)] },
    doorwayNavigation: { ...data.doorwayNavigation, defaultViews } };
}
