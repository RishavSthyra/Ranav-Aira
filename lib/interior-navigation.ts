import { clamp, degToRad, distancePlanar, dotPlanar, normalizePlanar } from "@/lib/exterior-tour/math";
import { getNodeHeading } from "@/lib/exterior-tour/nodes";
import type { DirectionalNavMap, ExteriorTourGraph, ExteriorTourNode, NavigationDirection } from "@/lib/exterior-tour/types";

const EMPTY_ADDITIONAL_NAVIGATION_PAIRS: ReadonlyArray<readonly [string, string]> = [];
const EMPTY_NAVIGATION_YAW_OVERRIDES: ReadonlyArray<readonly [string, string, number]> = [];

// A connected doorway can be diagonally ahead without falling into a narrow
// 45-degree sector. Accept the whole requested half-plane, but never use a
// destination behind the requested direction or invent a through-wall link.
export const FURNISHED_NAVIGATION_MAX_ANGLE = 90;

function vectorFromAngle(angle: number) {
  return {
    x: Math.cos(angle),
    y: Math.sin(angle),
    z: 0,
  };
}

export function getNavigationPairKey(firstNodeId: string, secondNodeId: string) {
  return [firstNodeId, secondNodeId].sort().join("::");
}

export function getNavigationYawOverride(
  overrides: ReadonlyArray<readonly [string, string, number]>,
  fromNodeId: string,
  toNodeId: string,
) {
  const override = overrides.find(
    ([from, to]) => from === fromNodeId && to === toNodeId,
  );

  return override ? degToRad(override[2]) : undefined;
}

export function getConnectedNavigationCandidates(
  graph: ExteriorTourGraph,
  activeNode: ExteriorTourNode,
  blockedNavigationPairKeys: ReadonlySet<string>,
  additionalNavigationPairs: ReadonlyArray<readonly [string, string]>,
) {
  const candidateIds = new Set(activeNode.neighbors.map((neighbor) => neighbor.id));

  for (const [firstNodeId, secondNodeId] of additionalNavigationPairs) {
    if (firstNodeId === activeNode.id) {
      candidateIds.add(secondNodeId);
    } else if (secondNodeId === activeNode.id) {
      candidateIds.add(firstNodeId);
    }
  }

  return graph.nodes.filter(
    (node) =>
      candidateIds.has(node.id) &&
      !blockedNavigationPairKeys.has(
        getNavigationPairKey(activeNode.id, node.id),
      ),
  );
}

export function getViewRelativeNavigationTargets(
  graph: ExteriorTourGraph,
  activeNode: ExteriorTourNode | undefined,
  currentYaw: number,
  connectedOnly = false,
  blockedNavigationPairKeys: ReadonlySet<string> = new Set(),
  additionalNavigationPairs: ReadonlyArray<readonly [string, string]> =
    EMPTY_ADDITIONAL_NAVIGATION_PAIRS,
  navigationYawOverrides: ReadonlyArray<readonly [string, string, number]> =
    EMPTY_NAVIGATION_YAW_OVERRIDES,
  maxDirectionAngle = 180,
): DirectionalNavMap {
  const emptyTarget = {
    forward: { direction: "forward" as const, node: null, score: -Infinity },
    left: { direction: "left" as const, node: null, score: -Infinity },
    right: { direction: "right" as const, node: null, score: -Infinity },
    backward: { direction: "backward" as const, node: null, score: -Infinity },
  };

  if (!activeNode) {
    return emptyTarget;
  }

  // Balcony yaw cannot turn towards the sliding door. Keep the explicit
  // doorway return on Back at every allowed facing (also used by the controller).
  if (activeNode.id.startsWith("unit_balcony_")) {
    const parent = getConnectedNavigationCandidates(graph, activeNode,
      blockedNavigationPairKeys, additionalNavigationPairs)
      .find(node => !node.id.startsWith("unit_balcony_")) ?? null;
    return { ...emptyTarget, backward: { direction: "backward", node: parent, score: parent ? 1 : -Infinity } };
  }

  const worldForwardAngle = getNodeHeading(activeNode) + currentYaw;
  const desiredAngles: Record<NavigationDirection, number> = {
    forward: worldForwardAngle,
    left: worldForwardAngle - Math.PI / 2,
    right: worldForwardAngle + Math.PI / 2,
    backward: worldForwardAngle + Math.PI,
  };
  const candidates = connectedOnly
    ? getConnectedNavigationCandidates(
        graph,
        activeNode,
        blockedNavigationPairKeys,
        additionalNavigationPairs,
      )
    : graph.nodes.filter((node) => node.id !== activeNode.id);

  return {
    forward: getBestDirectionalTarget(activeNode, candidates, desiredAngles.forward, "forward", navigationYawOverrides, maxDirectionAngle),
    left: getBestDirectionalTarget(activeNode, candidates, desiredAngles.left, "left", navigationYawOverrides, maxDirectionAngle),
    right: getBestDirectionalTarget(activeNode, candidates, desiredAngles.right, "right", navigationYawOverrides, maxDirectionAngle),
    backward: getBestDirectionalTarget(activeNode, candidates, desiredAngles.backward, "backward", navigationYawOverrides, maxDirectionAngle),
  };
}

function getBestDirectionalTarget(
  activeNode: ExteriorTourNode,
  candidates: ExteriorTourNode[],
  desiredAngle: number,
  direction: NavigationDirection,
  navigationYawOverrides: ReadonlyArray<readonly [string, string, number]>,
  maxDirectionAngle: number,
) {
  const desiredVector = vectorFromAngle(desiredAngle);
  const ranked = candidates
    .map((candidate) => {
      const delta = {
        x: candidate.rawPosition.x - activeNode.rawPosition.x,
        y: candidate.rawPosition.y - activeNode.rawPosition.y,
        z: 0,
      };
      const yawOverride = getNavigationYawOverride(
        navigationYawOverrides,
        activeNode.id,
        candidate.id,
      );
      const directionVector =
        yawOverride === undefined
          ? normalizePlanar(delta, desiredVector)
          : vectorFromAngle(getNodeHeading(activeNode) + yawOverride);
      const distance = distancePlanar(activeNode.rawPosition, candidate.rawPosition);
      const alignment = dotPlanar(directionVector, desiredVector);
      const distanceBias =
        1 - clamp(distance / Math.max(activeNode.nearestDistance * 4.75, 1), 0, 1);
      const outsideDirection = maxDirectionAngle === 90
        ? alignment <= 1e-8
        : alignment < Math.cos(degToRad(maxDirectionAngle)) - 1e-8;
      const score = (distance < 0.01 && yawOverride === undefined) || outsideDirection
        ? -Infinity : alignment * 0.82 + distanceBias * 0.18;

      return {
        direction,
        node: candidate,
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  // For the half-plane policy even a shallow diagonal is a valid move. The
  // old score threshold silently disabled these routes despite a valid link.
  if (!best || !Number.isFinite(best.score) || best.score < (maxDirectionAngle === 90 ? 0 : 0.1)) {
    return {
      direction,
      node: null,
      score: best?.score ?? -Infinity,
    };
  }

  return best;
}

