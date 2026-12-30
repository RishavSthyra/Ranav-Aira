import sourceNodes from "./RANAV ATRA GROUND FLOOR INTERIOR NEW LOBBY_pano_walkthrough_data.json";
import type { ExteriorAmenity } from "./exteriorAmenities";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import { AIRA_CLUBHOUSE_AVAILABLE_FRAMES, AIRA_CLUBHOUSE_PANO_BASE_PATH } from "@/lib/exterior-tour/clubhouse-assets";
import { getAiraClubhouseLocation } from "./airaClubhouseLocations";

export { AIRA_CLUBHOUSE_PANO_BASE_PATH };
// Runtime catalog is independent of local files and excludes unrendered frames.
export const airaClubhouseNodes: ExteriorPanoNodeSource[] = AIRA_CLUBHOUSE_AVAILABLE_FRAMES.map(frame => {
  const node = sourceNodes.find(candidate => candidate.frame === frame);
  if (!node) throw new Error(`Missing replacement clubhouse camera for frame ${frame}.`);
  return { ...node, panoId: `CLUBHOUSE 01.${String(frame).padStart(5, "0")}` };
});
export const AIRA_CLUBHOUSE_INITIAL_NODE_ID = "CLUBHOUSE_PANO_01_F0001";
export const AIRA_CLUBHOUSE_INITIAL_PREVIEW = `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/CLUBHOUSE 01.00001/preview.jpg`;
export const AIRA_CLUBHOUSE_INITIAL_VIEW = { yaw: 17.9671, pitch: -9.6122 };

export const airaClubhouseScenes: ExteriorAmenity[] = airaClubhouseNodes.map(node => {
  const location = getAiraClubhouseLocation(node.frame!);
  return {
    id: node.id,
    name: location.name,
    image: `${AIRA_CLUBHOUSE_PANO_BASE_PATH}/${node.panoId}/preview.jpg`,
    description: location.description,
    nodeIds: [node.id], primaryNodeId: node.id,
    startingPano: {
      name: node.panoId!, nodeId: node.id, yaw: node.yaw, pitch: node.pitch, roll: node.roll,
      facingAxis: node.facing_axis, angle: node.yaw,
      // Face reception on entry; preserve the export's world orientation vectors.
      viewYaw: node.frame === 1 ? AIRA_CLUBHOUSE_INITIAL_VIEW.yaw : node.yaw,
      viewPitch: node.frame === 1 ? AIRA_CLUBHOUSE_INITIAL_VIEW.pitch : node.pitch,
    },
    coordinate: { x: node.x, y: node.y, z: node.z }, summary: location.name,
  };
});
