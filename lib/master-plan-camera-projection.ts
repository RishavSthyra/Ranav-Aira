import { MathUtils, type PerspectiveCamera } from "three";

type MasterPlanProjection = {
  /** Vertical FOV, already converted from the stored horizontal FOV. */
  fov: number;
  projectionOffsetY?: number;
  /** Manual image-plane tilt in degrees, not a Chaos automatic-tilt readout. */
  verticalTiltDegrees?: number;
};

export function validateMasterPlanVerticalTilt(degrees: number) {
  if (!Number.isFinite(degrees) || Math.abs(degrees) > 45) {
    throw new RangeError("Master-plan vertical tilt must be finite and between -45 and 45 degrees.");
  }
}

export function applyMasterPlanCameraProjection(
  camera: PerspectiveCamera,
  { fov, projectionOffsetY = 0, verticalTiltDegrees = 0 }: MasterPlanProjection,
) {
  validateMasterPlanVerticalTilt(verticalTiltDegrees);
  camera.fov = fov;
  // Rebuild each time: adjustments must not accumulate between video frames.
  camera.updateProjectionMatrix();
  const elements = camera.projectionMatrix.elements;

  if (verticalTiltDegrees !== 0) {
    const radians = MathUtils.degToRad(verticalTiltDegrees);
    const tangent = Math.tan(radians);
    // Tilt the image plane about its horizontal center axis, keeping the
    // optical center ray fixed. Camera position/rotation and GLB stay untouched.
    // clip.w = -Z + tan(tilt) * Y; depth uses that same tilted frustum.
    elements[5] /= Math.cos(radians);
    elements[7] = tangent;
    elements[6] = -elements[10] * tangent;
  }

  // Apply the existing vertical screen shift after tilt (fraction of height).
  // At zero tilt this is exactly the previous elements[9] -= offset * 2.
  if (projectionOffsetY !== 0) {
    for (let column = 0; column < 4; column += 1) {
      elements[column * 4 + 1] += projectionOffsetY * 2 * elements[column * 4 + 3];
    }
  }
  // Rendering, hover and click raycasts must all use the identical projection.
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
