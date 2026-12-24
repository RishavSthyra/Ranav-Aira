import assert from "node:assert/strict";
import test from "node:test";
import { Quaternion, Vector3 } from "three";
import { fitMasterPlanAnchors } from "./master-plan-anchor-calibration";

const anchors = [new Vector3(1, 4, 10), new Vector3(2, 4, 11), new Vector3(3, 1, 10), new Vector3(4, 1, 11)];

test("all four anchors recover a shared translation, yaw and scale without distorting geometry", () => {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7);
  const translation = new Vector3(-120, 75, 260);
  const targets = anchors.map(point => point.clone().applyQuaternion(rotation).multiplyScalar(1000).add(translation));
  const fit = fitMasterPlanAnchors(anchors, targets);
  assert(Math.abs(fit.scale - 1000) < 1e-9);
  assert(new Quaternion(...fit.quaternion).angleTo(rotation) < 1e-7);
  assert(new Vector3(...fit.position).distanceTo(translation) < 1e-8);
  assert(fit.maxError < 1e-8);
  assert(fit.rmsError < 1e-8);
  assert.equal(fit.errors.length, 4);
});

test("lower-anchor disagreement is measured, not hidden by fitting only the first pair", () => {
  const targets = anchors.map(point => point.clone().multiplyScalar(1000));
  targets[3].x += 20;
  const fit = fitMasterPlanAnchors(anchors, targets);
  assert(fit.maxError > 5);
  assert(fit.errors[3] > 5);
  assert(fit.errors[0] > 0, "Every correspondence participates in the shared fit");
});

test("calibration rejects missing, mismatched, non-finite and degenerate correspondences", () => {
  assert.throws(() => fitMasterPlanAnchors([], []), /at least two matching/);
  assert.throws(() => fitMasterPlanAnchors(anchors, anchors.slice(0, 2)), /matching/);
  assert.throws(() => fitMasterPlanAnchors(anchors, [new Vector3(NaN, 0, 0), ...anchors.slice(1)]), /finite/);
  assert.throws(() => fitMasterPlanAnchors([anchors[0], anchors[0]], [anchors[1], anchors[2]]), /distinct/);
});
