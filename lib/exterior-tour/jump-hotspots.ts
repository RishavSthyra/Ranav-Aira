import { distancePlanar, dotPlanar, normalizePlanar, subVec3, wrapAngleRad } from "./math";
import { getNodeHeading } from "./nodes";
import type { ExteriorTourGraph, ExteriorTourNode } from "./types";

export const EXTERIOR_JUMP_LIMITS = {
  minSteps: 2,
  maxSteps: 6,
  minDistanceMetres: 6,
  maxDistanceMetres: 28,
  maxRouteDeviationMetres: 0.8,
  maxSegmentAngleDegrees: 25,
  maxDetourRatio: 1.04,
  worldUnitsPerMetre: 100,
  eyeLevelPitchDegrees: 2,
} as const;

export type ExteriorJumpHotspot = {
  sourceId: string;
  targetId: string;
  label: string;
  steps: number;
  distanceMetres: number;
  position: { yaw: number; pitch: number };
};

/** Follow the supplied camera route, never a nearest-neighbour shortcut through a building.
 * A shortcut is allowed only while every intervening segment stays in a narrow,
 * forward-moving corridor. Stop before bends rather than jumping round a corner.
 */
export function isStraightExteriorJumpPath(path: readonly ExteriorTourNode[]) {
  if (path.length < 3) return false;
  const start = path[0].rawPosition;
  const end = path[path.length - 1].rawPosition;
  if (path.some(node => ![node.rawPosition.x, node.rawPosition.y, node.rawPosition.z].every(Number.isFinite))) return false;
  const directDistance = distancePlanar(start, end);
  const limits = EXTERIOR_JUMP_LIMITS;
  if (directDistance < limits.minDistanceMetres * limits.worldUnitsPerMetre ||
    directDistance > limits.maxDistanceMetres * limits.worldUnitsPerMetre) return false;
  const axis = normalizePlanar(subVec3(end, start));
  const minAlignment = Math.cos(limits.maxSegmentAngleDegrees * Math.PI / 180);
  let routeDistance = 0;
  for (let index = 1; index < path.length; index++) {
    const point = path[index].rawPosition;
    const previous = path[index - 1].rawPosition;
    const segmentLength = distancePlanar(previous, point);
    if (segmentLength < 1 || dotPlanar(normalizePlanar(subVec3(point, previous)), axis) < minAlignment) return false;
    const fromStart = subVec3(point, start);
    const along = dotPlanar(fromStart, axis);
    const deviation = Math.abs(fromStart.x * axis.y - fromStart.y * axis.x);
    if (along < 0 || along > directDistance + 1 ||
      deviation > limits.maxRouteDeviationMetres * limits.worldUnitsPerMetre) return false;
    routeDistance += segmentLength;
  }
  return routeDistance <= directDistance * limits.maxDetourRatio;
}

/** At most one useful distant stop in either direction along the existing route. */
export function getExteriorJumpHotspots(graph: ExteriorTourGraph, sourceId: string): ExteriorJumpHotspot[] {
  const source = graph.byId[sourceId];
  const sourceIndex = graph.order.indexOf(sourceId);
  if (!source || sourceIndex < 0) return [];
  const limits = EXTERIOR_JUMP_LIMITS;
  return [-1, 1].flatMap(direction => {
    const path = [source];
    let target: ExteriorTourNode | undefined;
    let targetSteps = 0;
    for (let steps = 1; steps <= limits.maxSteps; steps++) {
      const candidate = graph.byId[graph.order[sourceIndex + steps * direction]];
      if (!candidate) break;
      path.push(candidate);
      if (steps < limits.minSteps) continue;
      if (!isStraightExteriorJumpPath(path)) break;
      target = candidate;
      targetSteps = steps;
    }
    if (!target) return [];
    const delta = subVec3(target.rawPosition, source.rawPosition);
    const distance = distancePlanar(target.rawPosition, source.rawPosition);
    return [{
      sourceId, targetId: target.id, label: target.label, steps: targetSteps,
      distanceMetres: distance / limits.worldUnitsPerMetre,
      position: {
        yaw: wrapAngleRad(Math.atan2(delta.y, delta.x) - getNodeHeading(source)),
        // Float just above eye level, consistently for near and distant targets.
        pitch: limits.eyeLevelPitchDegrees * Math.PI / 180,
      },
    }];
  });
}
