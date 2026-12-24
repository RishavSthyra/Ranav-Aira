import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { MasterPlanCameraConfig, Vector3Config } from "@/types/developer-config";

export type OrbitCameraStop = {
  frame: number;
  // Same centimetres and axes as master-plan-orbit-camera.json (Z is up).
  position: Vector3Config;
  rotationDegrees: { pitch: number; yaw: number; roll: number };
  projectionOffsetY?: number;
};

function stopQuaternion(stop: OrbitCameraStop) {
  const pitch = MathUtils.degToRad(stop.rotationDegrees.pitch);
  const yaw = MathUtils.degToRad(stop.rotationDegrees.yaw);
  const forward = new Vector3(
    Math.cos(pitch) * Math.cos(yaw),
    Math.cos(pitch) * Math.sin(yaw),
    Math.sin(pitch),
  );
  const right = new Vector3(-Math.sin(yaw), Math.cos(yaw), 0).applyAxisAngle(
    forward,
    MathUtils.degToRad(stop.rotationDegrees.roll),
  );
  // Match the render-to-Three basis used by the original orbit importer.
  forward.set(forward.x, forward.z, forward.y);
  right.set(right.x, right.z, right.y);
  const up = right.clone().cross(forward).normalize();
  return new Quaternion().setFromRotationMatrix(
    new Matrix4().makeBasis(right.normalize(), up, forward.negate().normalize()),
  ).normalize();
}

// Interpolate edits as corrections to the exported orbit, rather than replacing
// its 360 exact cameras with an approximate four-point camera path.
export function applyOrbitCameraStops(
  cameras: MasterPlanCameraConfig[],
  stops: readonly OrbitCameraStop[],
): MasterPlanCameraConfig[] {
  if (stops.length < 2) throw new Error("At least two orbit camera stops are required.");
  const indexes = new Set<number>();
  const corrections = stops.map((stop) => {
    if (!Number.isInteger(stop.frame) || stop.frame < 0 || stop.frame >= cameras.length || indexes.has(stop.frame)) {
      throw new Error("Orbit camera stops must have distinct, valid zero-based frames.");
    }
    indexes.add(stop.frame);
    const source = cameras[stop.frame];
    const offset = new Vector3(stop.position.x, stop.position.z, stop.position.y)
      .sub(new Vector3(source.position.x, source.position.y, source.position.z));
    const rotation = stopQuaternion(stop).multiply(new Quaternion(...source.quaternion).invert());
    // Avoid numerical changes when the editable values match the JSON export.
    if (rotation.angleTo(new Quaternion()) < 1e-7) rotation.identity();
    return { frame: stop.frame, offset, rotation, projection: (stop.projectionOffsetY ?? source.projectionOffsetY ?? 0) - (source.projectionOffsetY ?? 0) };
  }).sort((a, b) => a.frame - b.frame);

  return cameras.map((camera, frame) => {
    let index = corrections.findLastIndex((stop) => stop.frame <= frame);
    if (index < 0) index = corrections.length - 1;
    const start = corrections[index];
    const end = corrections[(index + 1) % corrections.length];
    const span = (end.frame - start.frame + cameras.length) % cameras.length;
    const progress = ((frame - start.frame + cameras.length) % cameras.length) / span;
    const offset = start.offset.clone().lerp(end.offset, progress);
    const rotation = start.rotation.clone().slerp(end.rotation, progress);
    const quaternion = rotation.multiply(new Quaternion(...camera.quaternion));
    return {
      ...camera,
      position: { x: camera.position.x + offset.x, y: camera.position.y + offset.y, z: camera.position.z + offset.z },
      quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
      projectionOffsetY: (camera.projectionOffsetY ?? 0) + MathUtils.lerp(start.projection, end.projection, progress),
    };
  });
}
