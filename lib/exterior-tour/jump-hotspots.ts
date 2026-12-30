import { distancePlanar, dotPlanar, normalizePlanar, subVec3, wrapAngleRad } from "./math";
import { getNodeHeading } from "./nodes";
import type { ExteriorTourGraph, ExteriorTourNode } from "./types";
import { airaExteriorGroundRingPlacements } from "../../data/airaExteriorGroundRings";

export const EXTERIOR_JUMP_LIMITS = {
  minSteps: 2,
  maxSteps: 6,
  minDistanceMetres: 6,
  maxDistanceMetres: 28,
  maxRouteDeviationMetres: 0.8,
  maxSegmentAngleDegrees: 25,
  maxDetourRatio: 1.04,
  worldUnitsPerMetre: 100,
  groundElevationWorldUnits: 0,
  maxAnchorDistanceMetres: 6,
} as const;

export type ExteriorJumpHotspot = {
  sourceId: string;
  targetId: string;
  label: string;
  /** Accessible destination copy for room entrances (no visible tooltip). */
  ariaLabel?: string;
  steps: number;
  distanceMetres: number;
  /** Route stop defining the bearing; a wide gap uses a nearer point on that segment. */
  anchorId: string;
  groundPosition: { x: number; y: number; z: number };
  radiusMetres?: number;
  calibrated: boolean;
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

/** One grounded route cue per available direction. Shorten jumps before corners. */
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
      if (![candidate.rawPosition.x, candidate.rawPosition.y, candidate.rawPosition.z].every(Number.isFinite)) break;
      if (distancePlanar(path[path.length - 1].rawPosition, candidate.rawPosition) > limits.maxDistanceMetres * limits.worldUnitsPerMetre) break;
      path.push(candidate);
      // At a sharp bend the next real camera is safer than cutting landscaping.
      if (steps === 1) { target = candidate; targetSteps = 1; }
      if (steps < limits.minSteps) continue;
      if (!isStraightExteriorJumpPath(path)) break;
      target = candidate;
      targetSteps = steps;
    }
    if (!target) return [];
    // Stay on a real camera-route stop, within comfortable viewing distance.
    const safePath = path.slice(1, targetSteps + 1);
    const anchor = [...safePath].reverse().find(node => distancePlanar(source.rawPosition, node.rawPosition) <= limits.maxAnchorDistanceMetres * limits.worldUnitsPerMetre) || safePath[0];
    const delta = subVec3(anchor.rawPosition, source.rawPosition);
    const distance = distancePlanar(target.rawPosition, source.rawPosition);
    const placement = airaExteriorGroundRingPlacements[source.id]?.[direction === 1 ? "forward" : "backward"];
    const anchorDistance = placement?.distanceMetres ?? Math.min(limits.maxAnchorDistanceMetres, distancePlanar(anchor.rawPosition, source.rawPosition) / limits.worldUnitsPerMetre);
    const yaw = wrapAngleRad(placement?.yawDegrees !== undefined ? placement.yawDegrees * Math.PI / 180 : Math.atan2(delta.y, delta.x) - getNodeHeading(source));
    const groundY = (limits.groundElevationWorldUnits - source.rawPosition.z) / limits.worldUnitsPerMetre;
    if (![anchorDistance, groundY].every(Number.isFinite) || anchorDistance < 0.5 || groundY >= 0) return [];
    return [{
      sourceId, targetId: target.id, label: target.label, steps: targetSteps,
      distanceMetres: distance / limits.worldUnitsPerMetre,
      anchorId: anchor.id,
      calibrated: Boolean(placement),
      ...(placement?.radiusMetres ? { radiusMetres: placement.radiusMetres } : {}),
      groundPosition: { x: -Math.sin(yaw) * anchorDistance, y: groundY, z: Math.cos(yaw) * anchorDistance },
      position: {
        yaw,
        pitch: Math.atan2(groundY, anchorDistance),
      },
    }];
  });
}
