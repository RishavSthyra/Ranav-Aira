import { Quaternion, Vector3 } from "three";
import type { Vector3Config } from "@/types/developer-config";

/** Fit an upright, uniform-scale model to every supplied anchor in Y-up space.
 * Translation, yaw and scale are shared by the whole scene: never distort
 * individual units or tilt the building to force inconsistent anchors to fit. */
export function fitMasterPlanAnchors(
  modelAnchors: readonly Vector3Config[],
  worldAnchors: readonly Vector3Config[],
) {
  if (modelAnchors.length < 2 || modelAnchors.length !== worldAnchors.length) {
    throw new Error("Model and world calibration need at least two matching anchors.");
  }
  const toVector = (point: Vector3Config) => {
    if (![point.x, point.y, point.z].every(Number.isFinite)) {
      throw new Error("Calibration anchors must be finite.");
    }
    return new Vector3(point.x, point.y, point.z);
  };
  const models = modelAnchors.map(toVector);
  const worlds = worldAnchors.map(toVector);
  const centroid = (points: Vector3[]) =>
    points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(points.length);
  const modelCenter = centroid(models);
  const worldCenter = centroid(worlds);
  const modelOffsets = models.map(point => point.clone().sub(modelCenter));
  const worldOffsets = worlds.map(point => point.clone().sub(worldCenter));
  let cosineTerm = 0, sineTerm = 0, modelVariance = 0, modelGroundVariance = 0, worldGroundVariance = 0;
  modelOffsets.forEach((model, index) => {
    const world = worldOffsets[index];
    cosineTerm += model.x * world.x + model.z * world.z;
    sineTerm += model.z * world.x - model.x * world.z;
    modelVariance += model.lengthSq();
    modelGroundVariance += model.x ** 2 + model.z ** 2;
    worldGroundVariance += world.x ** 2 + world.z ** 2;
  });
  if (modelGroundVariance < Number.EPSILON || worldGroundVariance < Number.EPSILON ||
      Math.hypot(cosineTerm, sineTerm) < Number.EPSILON) {
    throw new Error("Calibration anchors must be distinct and correspond in the ground plane.");
  }
  const quaternion = new Quaternion().setFromAxisAngle(
    new Vector3(0, 1, 0), Math.atan2(sineTerm, cosineTerm),
  );
  const covariance = modelOffsets.reduce((sum, model, index) =>
    sum + model.clone().applyQuaternion(quaternion).dot(worldOffsets[index]), 0);
  const scale = covariance / modelVariance;
  if (!Number.isFinite(scale) || scale <= 0) throw new Error("Invalid calibration scale.");
  const position = worldCenter.clone().sub(modelCenter.clone().applyQuaternion(quaternion).multiplyScalar(scale));
  const errors = models.map((model, index) =>
    model.clone().applyQuaternion(quaternion).multiplyScalar(scale).add(position).distanceTo(worlds[index]));
  return {
    position: position.toArray(),
    quaternion: quaternion.toArray(),
    scale,
    errors,
    maxError: Math.max(...errors),
    rmsError: Math.sqrt(errors.reduce((sum, error) => sum + error ** 2, 0) / errors.length),
  };
}
