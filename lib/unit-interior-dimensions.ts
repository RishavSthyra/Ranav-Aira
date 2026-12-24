import measurements from "@/data/interior-dimensions/measurements.json";
import placements from "@/data/interior-dimensions/placements.json";
import minimaps from "@/data/unit-interior-minimaps.json";
import type { BareShellPlanRecord } from "@/lib/unit-interior-tours";
import type { ExteriorPanoNodeSource } from "@/lib/exterior-tour/types";
import type { InteriorWallDimensions } from "@/types/interior-dimensions";

type Placement = { room: string; u: number; v: number; size: number; rotation?: number };
type Layout = { plans: string[]; roomSet: string; nodes: Partial<Record<string, Placement>> };
const layouts: Layout[] = placements.layouts;
const roomNames: Record<string, string> = measurements.roomNames;
const roomSets: Record<string, Record<string, string>> = measurements.sets;
const sourceImages: Record<string, string> = placements.sourceImages;
const layoutByPlan = new Map<string, Layout>();
for (const layout of layouts) {
  for (const plan of layout.plans) {
    if (layoutByPlan.has(plan)) throw new Error(`Duplicate dimension layout: ${plan}`);
    layoutByPlan.set(plan, layout);
  }
}

export function getUnitInteriorDimensions(record: BareShellPlanRecord, nodes: ExteriorPanoNodeSource[]) {
  const layout = layoutByPlan.get(record.planId);
  const markers: InteriorWallDimensions = {};
  if (!layout) return markers;
  const rooms = roomSets[layout.roomSet];
  const planImage = (minimaps.plans as Record<string, { imageR2Key: string }>)[record.planId];
  if (!rooms || !planImage?.imageR2Key.includes("/v3-corrected/")
    || sourceImages[record.planId] !== planImage.imageR2Key) {
    throw new Error(`Missing corrected dimension source for ${record.planId}`);
  }
  for (const [point, placement] of Object.entries(layout.nodes)) {
    if (!placement) {
      throw new Error(`Invalid dimension placement: ${record.planId} point ${point}`);
    }
    const node = nodes[Number(point) - 1];
    const { room, u, v, size } = placement;
    if (!/^[1-9]\d*$/.test(point) || !node || !Number.isFinite(node.yaw)
      || !roomNames[room] || !rooms[room] || ![u, v, size].every(Number.isFinite)
      || (placement.rotation !== undefined && !Number.isFinite(placement.rotation))
      || u < 0 || u > 1 || v <= 0 || v >= 1 || size <= 0 || size > 3) {
      throw new Error(`Invalid dimension placement: ${record.planId} point ${point}`);
    }
    // The rendered plan axes are rotated 13 degrees in the Tower D exports.
    // Orient the text plane along the nearest wall axis, not toward the viewer.
    const yawDegrees = (u - 0.5) * 360;
    const planAxis = record.representativeUnit.startsWith("D") ? 13 : 0;
    const worldRay = node.yaw + yawDegrees;
    const normal = Math.round((worldRay - planAxis) / 90) * 90 + planAxis;
    const name = (layout.roomSet === "a2" || layout.roomSet === "b2")
      ? room === "living" ? "Living" : room === "kitchen" ? "Kitchen / Dining" : roomNames[room]
      : roomNames[room];
    markers[node.id] = [{
      roomName: name, dimensions: rooms[room],
      roomNumber: String(Object.keys(rooms).indexOf(room) + 1).padStart(2, "0"),
      yaw: yawDegrees * Math.PI / 180, pitch: (0.5 - v) * Math.PI,
      size, rotation: { yaw: placement.rotation ?? normal - worldRay, pitch: 0, roll: 0 }, tone: "ink",
    }];
  }
  return markers;
}
