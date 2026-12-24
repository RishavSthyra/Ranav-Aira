import { DoubleSide, EqualDepth, FrontSide, MeshBasicMaterial } from "three";

/** AIRA's full GLB is an opaque, colourless depth prepass, not a glass layer. */
export function createMasterPlanOcclusionMaterial(visibleSurfaceOnly = false) {
  return new MeshBasicMaterial({
    colorWrite: false,
    depthTest: true,
    depthWrite: true,
    opacity: visibleSurfaceOnly ? 1 : 0,
    side: DoubleSide,
    toneMapped: false,
    transparent: !visibleSurfaceOnly,
  });
}

export function createMasterPlanHighlightFillMaterial(
  color: string,
  opacity: number,
  visibleSurfaceOnly = false,
) {
  return new MeshBasicMaterial({
    color,
    depthTest: true,
    depthWrite: false,
    // The same unmodified geometry/matrix has already written the nearest depth.
    // Do not pull hidden back walls/caps in front of that depth with polygonOffset.
    ...(visibleSurfaceOnly ? { depthFunc: EqualDepth, forceSinglePass: true } : {}),
    opacity,
    polygonOffset: !visibleSurfaceOnly,
    polygonOffsetFactor: visibleSurfaceOnly ? 0 : -1,
    polygonOffsetUnits: visibleSurfaceOnly ? 0 : -1,
    side: visibleSurfaceOnly ? FrontSide : DoubleSide,
    toneMapped: false,
    transparent: true,
  });
}

/** Native-resolution edges when stopped, bounded GPU cost while scrubbing. */
export function getAiraMasterPlanCanvasDpr({
  tier,
  touchProfile,
  isMoving,
}: {
  tier: "standard" | "constrained" | "low";
  touchProfile: "desktop" | "tablet" | "mobile";
  isMoving: boolean;
}): [number, number] {
  if (isMoving) return [0.5, 0.75];
  if (tier === "low") return [1, 1];
  if (tier === "constrained" || touchProfile === "mobile") return [1, 1.25];
  return [1, 1.5];
}
