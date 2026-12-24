import sourceNodes from "./Aira by Ranav - Final Assets Relinked - Optimized Instanced Landscape - Restored Forest Sizes_pano_walkthrough_data.json";
import type { ExteriorAmenity } from "./exteriorAmenities";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import { getAiraExteriorLocation } from "./airaExteriorLocations";
import { AIRA_EXTERIOR_PANO_BASE_PATH, getAiraExteriorPanoFolder } from "@/lib/exterior-tour/aira-assets";

export { AIRA_EXTERIOR_PANO_BASE_PATH } from "@/lib/exterior-tour/aira-assets";

// This export contains exactly frames 0–50, matching the 51 supplied renders.
// Preserve its coordinates and orientation vectors without legacy overrides.
export const airaExteriorNodes: ExteriorPanoNodeSource[] = sourceNodes
  .map((node) => ({
    ...node,
    panoId: getAiraExteriorPanoFolder(node.frame),
  }));

export const AIRA_EXTERIOR_INITIAL_NODE_ID = airaExteriorNodes[0].id;
export const AIRA_EXTERIOR_INITIAL_PREVIEW =
  `${AIRA_EXTERIOR_PANO_BASE_PATH}/${airaExteriorNodes[0].panoId}/preview.jpg`;

// Viewer-only framing from the approved first-scene camera; world vectors stay unchanged.
const initialView = {
  yaw: -2.864,
  pitch: 3.0233,
  angle: -2.864,
  viewYaw: -2.864,
  viewPitch: 3.0233,
};

// Keep all 51 camera stops; location names are independent of the scene counter.
export const airaExteriorScenes: ExteriorAmenity[] = airaExteriorNodes.map((node) => ({
  id: node.id,
  name: getAiraExteriorLocation(node.frame!).name,
  image: `${AIRA_EXTERIOR_PANO_BASE_PATH}/${node.panoId}/preview.jpg`,
  description: getAiraExteriorLocation(node.frame!).description,
  nodeIds: [node.id],
  primaryNodeId: node.id,
  startingPano: {
    name: node.panoId!,
    nodeId: node.id,
    yaw: node.yaw,
    pitch: node.pitch,
    roll: node.roll,
    facingAxis: node.facing_axis,
    angle: node.yaw,
    viewYaw: node.yaw,
    viewPitch: node.pitch,
    ...(node.id === AIRA_EXTERIOR_INITIAL_NODE_ID ? initialView : {}),
  },
  coordinate: { x: node.x, y: node.y, z: node.z },
  summary: `Exterior view ${node.frame! + 1} / ${airaExteriorNodes.length}`,
}));
