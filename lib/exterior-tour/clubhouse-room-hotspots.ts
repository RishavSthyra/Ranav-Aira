import { airaClubhouseGroundRings, type ClubhouseRoomRingPlacement } from "../../data/airaClubhouseGroundRings";
import { getAiraClubhouseLocation } from "../../data/airaClubhouseLocations";
import type { ExteriorJumpHotspot } from "./jump-hotspots";
import type { ExteriorTourGraph } from "./types";

// A local panorama-space floor, independent of the export's scene scale/Z origin.
// Pitch controls the photographed floor location; a shared plane keeps every
// ring horizontal and perspective-correct as the user pans or zooms.
export const CLUBHOUSE_RING_EYE_HEIGHT_METRES = 1.65;
export const CLUBHOUSE_ROOM_RING_RADIUS_METRES = 0.30;

export function getClubhouseRoomHotspots(graph: ExteriorTourGraph, sourceId: string): ExteriorJumpHotspot[] {
  const source = graph.byId[sourceId];
  if (!source || !/^CLUBHOUSE_PANO_01_F\d{4}$/.test(sourceId)) return [];
  const frame = Number(sourceId.slice(-4));
  const placements: readonly ClubhouseRoomRingPlacement[] =
    airaClubhouseGroundRings[frame as keyof typeof airaClubhouseGroundRings] ?? [];
  return placements.flatMap(placement => {
    const targetId = `CLUBHOUSE_PANO_01_F${String(placement.targetFrame).padStart(4, "0")}`;
    if (!graph.byId[targetId] || targetId === sourceId) return [];
    const yaw = placement.yawDegrees * Math.PI / 180;
    const pitch = placement.pitchDegrees * Math.PI / 180;
    const distance = CLUBHOUSE_RING_EYE_HEIGHT_METRES / Math.tan(-pitch);
    const label = getAiraClubhouseLocation(placement.targetFrame).name;
    return [{
      sourceId, targetId, label, ariaLabel: `Go to ${label}`,
      // One deliberate room choice, not a sequential camera skip.
      steps: 1, distanceMetres: distance, anchorId: targetId, calibrated: true,
      radiusMetres: CLUBHOUSE_ROOM_RING_RADIUS_METRES,
      groundPosition: {
        x: -Math.sin(yaw) * distance,
        y: -CLUBHOUSE_RING_EYE_HEIGHT_METRES,
        z: Math.cos(yaw) * distance,
      },
      position: { yaw, pitch },
    }];
  });
}
