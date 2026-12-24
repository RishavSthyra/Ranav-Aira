export type PlanRotation = 0 | 90 | 180 | 270;

// Preserve the supplied artwork's original orientation in every unit-plan view.
// Keep the shared API so thumbnails, comparison and zoom all use the same policy.
export function getUnitPlanRotation(sourcePath: string): PlanRotation {
  void sourcePath;
  return 0;
}

export function getUnitPlanFrameStyle(rotation: PlanRotation) {
  const quarterTurn = rotation === 90 || rotation === 270;
  return {
    width: quarterTurn ? "100cqh" : "100%",
    height: quarterTurn ? "100cqw" : "100%",
    transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
  };
}
