import sourceNodes from "./RANAV ATRA GROUND FLOOR INTERIOR_pano_walkthrough_data.json";
import type { ExteriorAmenity } from "./exteriorAmenities";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import { AIRA_CLUBHOUSE_PANO_BASE_PATH } from "@/lib/exterior-tour/clubhouse-assets";

export { AIRA_CLUBHOUSE_PANO_BASE_PATH };
// Frame 0 is retained only in the source export/upload, never in the runtime tour.
export const airaClubhouseNodes: ExteriorPanoNodeSource[] = sourceNodes.filter(node => node.frame !== 0).map(node => ({
  ...node, panoId: `CLUBHOUSE PANO.${String(node.frame).padStart(5, "0")}`,
}));
export const AIRA_CLUBHOUSE_INITIAL_NODE_ID = "CLUBHOUSE_PANO_01_F0001";
export const AIRA_CLUBHOUSE_INITIAL_PREVIEW = `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/CLUBHOUSE PANO.00001/preview.jpg`;
export const AIRA_CLUBHOUSE_INITIAL_VIEW = { yaw: 17.9671, pitch: -9.6122 };

export const airaClubhouseScenes: ExteriorAmenity[] = airaClubhouseNodes.map(node => ({
  id: node.id,
  name: node.frame === 1 ? "Clubhouse Entrance" : `Scene ${String(node.frame! + 1).padStart(2, "0")}`,
  image: `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/${node.panoId}/preview.jpg`,
  description: "Explore the AIRA clubhouse ground floor.",
  nodeIds: [node.id], primaryNodeId: node.id,
  startingPano: {
    name: node.panoId!, nodeId: node.id, yaw: node.yaw, pitch: node.pitch, roll: node.roll,
    facingAxis: node.facing_axis, angle: node.yaw,
    // Face reception on entry; preserve the export's world orientation vectors.
    viewYaw: node.frame === 1 ? AIRA_CLUBHOUSE_INITIAL_VIEW.yaw : node.yaw,
    viewPitch: node.frame === 1 ? AIRA_CLUBHOUSE_INITIAL_VIEW.pitch : node.pitch,
  },
  coordinate: { x: node.x, y: node.y, z: node.z }, summary: "Clubhouse ground floor",
}));
