import assert from "node:assert/strict";
import test from "node:test";
import { MathUtils, Matrix4, PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import { applyMasterPlanCameraProjection } from "./master-plan-camera-projection";

const createCamera = () => new PerspectiveCamera(37, 16 / 9, 100, 500000);
const assertNear = (actual: number, expected: number, message?: string) =>
  assert(Math.abs(actual - expected) < 1e-9, message ?? `${actual} != ${expected}`);

test("neutral tilt exactly preserves the old projection and screen offset", () => {
  for (const offset of [0, 0.02, -0.02]) {
    const previous = createCamera();
    previous.projectionMatrix.elements[9] -= offset * 2;
    const camera = createCamera();
    applyMasterPlanCameraProjection(camera, { fov: 37, projectionOffsetY: offset });
    assert.deepEqual(camera.projectionMatrix.elements, previous.projectionMatrix.elements);
    assert.deepEqual(camera.projectionMatrixInverse.elements, previous.projectionMatrix.clone().invert().elements);
  }
});

test("positive, negative and tiny decimal tilts are preserved without accumulation", () => {
  const camera = createCamera();
  for (const tilt of [0.05, -0.05, 0.0012345]) {
    applyMasterPlanCameraProjection(camera, { fov: 37, verticalTiltDegrees: tilt });
    assertNear(camera.projectionMatrix.elements[7], Math.tan(MathUtils.degToRad(tilt)));
    assert.notEqual(camera.projectionMatrix.elements[7], 0);
    const first = camera.projectionMatrix.clone();
    for (let frame = 0; frame < 360; frame += 1) {
      applyMasterPlanCameraProjection(camera, { fov: 37, verticalTiltDegrees: tilt });
    }
    assert.deepEqual(camera.projectionMatrix.elements, first.elements);
  }
  applyMasterPlanCameraProjection(camera, { fov: 37, verticalTiltDegrees: 0 });
  assert.deepEqual(camera.projectionMatrix.elements, createCamera().projectionMatrix.elements);
});

test("tilt keeps the center ray, camera pose and nominal FOV unchanged", () => {
  const camera = createCamera();
  camera.position.set(5, 15, 20);
  camera.rotation.set(-0.1, 0.3, 0.01);
  camera.updateMatrixWorld(true);
  const pose = camera.matrixWorld.clone();
  const centerRay = new Raycaster();
  centerRay.setFromCamera(new Vector2(), camera);
  const expected = centerRay.ray.direction.clone();
  for (const tilt of [0.05, -0.05]) {
    applyMasterPlanCameraProjection(camera, { fov: 37, verticalTiltDegrees: tilt });
    centerRay.setFromCamera(new Vector2(), camera);
    assert(centerRay.ray.direction.distanceTo(expected) < 1e-12);
    assert.deepEqual(camera.matrixWorld.elements, pose.elements);
    assert.equal(camera.fov, 37);
  }
});

test("image-plane tilt can correct converging verticals without rotating the model", () => {
  const camera = createCamera();
  camera.rotation.x = MathUtils.degToRad(-10);
  camera.updateMatrixWorld(true);
  for (const x of [-100, 100]) {
    const bottom = new Vector3(x, -100, -1000);
    const top = new Vector3(x, 100, -1000);
    applyMasterPlanCameraProjection(camera, { fov: 37 });
    assert(Math.abs(top.clone().project(camera).x - bottom.clone().project(camera).x) > 0.001);
    applyMasterPlanCameraProjection(camera, { fov: 37, verticalTiltDegrees: 10 });
    assertNear(top.clone().project(camera).x, bottom.clone().project(camera).x);
  }
});

test("rendered positions and hover/click rays agree after tilt and shift", () => {
  const camera = createCamera();
  camera.position.set(10, 5, 20);
  camera.rotation.set(-0.1, 0.2, 0.03);
  camera.updateMatrixWorld(true);
  for (const tilt of [-0.05, 0, 0.05, 10]) {
    for (const shift of [-0.02, 0, 0.02]) {
      applyMasterPlanCameraProjection(camera, {
        fov: 37, verticalTiltDegrees: tilt, projectionOffsetY: shift,
      });
      for (const localPoint of [new Vector3(-100, 50, -1000), new Vector3(75, -125, -2000)]) {
        const worldPoint = localPoint.clone().applyMatrix4(camera.matrixWorld);
        const ndc = worldPoint.clone().project(camera);
        const raycaster = new Raycaster();
        raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
        assert(raycaster.ray.distanceToPoint(worldPoint) < 1e-8);
        assert(worldPoint.clone().project(camera).unproject(camera).distanceTo(worldPoint) < 1e-8);
      }
      const identity = camera.projectionMatrix.clone().multiply(camera.projectionMatrixInverse);
      identity.elements.forEach((element, index) => assertNear(element, new Matrix4().elements[index]));
    }
  }
});

test("invalid and excessive tilt values fail explicitly", () => {
  for (const tilt of [NaN, Infinity, -Infinity, 45.01, -45.01]) {
    assert.throws(() => applyMasterPlanCameraProjection(createCamera(), {
      fov: 37, verticalTiltDegrees: tilt,
    }), /vertical tilt must be finite and between -45 and 45/);
  }
});
