import type { BareShellPlanRecord } from "@/lib/unit-interior-tours";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import type { InteriorDeveloperConfig } from "@/types/developer-config";
import { getUnitInteriorMinimap } from "@/lib/unit-interior-minimaps";
import { getUnitInteriorDimensions } from "@/lib/unit-interior-dimensions";

export type UnitInteriorPlanData = {
  planId: string;
  configuration: string;
  representativeUnit: string;
  floorVariant: string;
  assetKeyPrefix: string;
  panoramaCount: number;
  panos: Array<ExteriorPanoNodeSource & { panoFolder: string }>;
};

export function buildUnitInteriorPanoData(record: BareShellPlanRecord, data: UnitInteriorPlanData) {
  if (data.planId !== record.planId || data.configuration !== record.configuration
    || data.floorVariant !== record.floorVariant || data.representativeUnit !== record.representativeUnit
    || data.assetKeyPrefix !== record.assetKeyPrefix || data.panoramaCount !== record.panoramaCount
    || data.panos.length !== record.panoramaCount || !data.panos.length) {
    throw new Error(`Invalid interior plan metadata: ${record.planId}`);
  }
  const ids = new Set<string>();
  const folders = new Set<string>();
  const labels: Record<string, string> = {};
  const nodes = data.panos.map((pano, index): ExteriorPanoNodeSource => {
    if (!/^PANO\.\d{5}$/.test(pano.panoFolder) || ids.has(pano.id) || folders.has(pano.panoFolder)
      || ![pano.x, pano.y, pano.z, pano.yaw, pano.pitch, pano.roll].every(Number.isFinite)) {
      throw new Error(`Invalid panorama in ${record.planId}: ${pano.id}`);
    }
    ids.add(pano.id);
    folders.add(pano.panoFolder);
    labels[pano.id] = `Point ${String(index + 1).padStart(2, "0")}`;
    // The timeline frame is NOT a folder number. Only the explicit generated
    // panoFolder determines the media key; original exports remain unchanged.
    return {
      id: pano.id, x: pano.x, y: pano.y, z: pano.z,
      yaw: pano.yaw, pitch: pano.pitch, roll: pano.roll, frame: pano.frame,
      facing_axis: pano.facing_axis, forward_vector: pano.forward_vector,
      right_vector: pano.right_vector, left_vector: pano.left_vector,
      image_filename: `${pano.panoFolder}.jpeg`,
    };
  });
  // Timeline order is a render itinerary, NOT room connectivity. In particular
  // B-01 point 08 has point 03 straight ahead, despite being five export steps
  // earlier. Retain spatial neighbors and only add short itinerary edges so a
  // sparse branch is reachable without allowing long room-skipping jumps.
  const additionalNavigationPairs: Array<[string, string]> = [];
  const blockedNavigationPairs: Array<[string, string]> = [];
  for (let index = 0; index < nodes.length - 1; index++) {
    const next = nodes[index + 1];
    if (Math.hypot(nodes[index].x - next.x, nodes[index].y - next.y) <= 350) {
      additionalNavigationPairs.push([nodes[index].id, next.id]);
    }
  }
  // Keep source manifests compatible with local generation/offline packaging;
  // the webapp resolves v2 media through the signed Cloudflare asset pipeline.
  const panoBasePath = record.assetKeyPrefix.replace(
    /^\/interior-bareshell-48-plans-v2\//,
    "TULA/Panos/interior-bareshell-48-plans-v2/",
  );
  const config: InteriorDeveloperConfig = {
    furnishedPanoBasePath: panoBasePath,
    bareShellPanoBasePath: panoBasePath,
    balconyPanoBasePath: panoBasePath,
    furnishedNodes: [], bareShellNodes: nodes, balconyNodes: [],
    bareShellInitialNodeId: nodes[0].id,
  };
  return { config, labels, additionalNavigationPairs, blockedNavigationPairs, minimap: getUnitInteriorMinimap(record, nodes), dimensionMarkers: getUnitInteriorDimensions(record, nodes) };
}
