import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { DoubleSide, EqualDepth, Euler, FrontSide, LessEqualDepth, Matrix4, Mesh, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import calibration from "../data/aira-masterplan-calibration.json";
import { applyMasterPlanCameraProjection } from "./master-plan-camera-projection";
import { createMasterPlanHighlightFillMaterial, createMasterPlanOcclusionMaterial, getAiraMasterPlanCanvasDpr } from "./master-plan-highlight-rendering";

test("AIRA writes all building depths before transparent highlights, without painting the video", () => {
  const material = createMasterPlanOcclusionMaterial(true);
  assert.equal(material.transparent, false, "Must enter the opaque prepass before any highlight");
  assert.equal(material.colorWrite, false);
  assert.equal(material.depthWrite, true);
  assert.equal(material.depthTest, true);
  assert.equal(material.side, DoubleSide, "Even unlabelled/rear/common surfaces remain occluders");
  material.dispose();
});

test("AIRA highlights only the nearest front-facing surface with no depth bias or rear-face pass", () => {
  for (const color of ["#4ade80", "#fb7185", "#facc15"]) {
    const material = createMasterPlanHighlightFillMaterial(color, 0.52, true);
    assert.equal(material.side, FrontSide);
    assert.equal(material.depthFunc, EqualDepth);
    assert.equal(material.depthTest, true);
    assert.equal(material.depthWrite, false);
    assert.equal(material.polygonOffset, false);
    assert.equal(material.polygonOffsetFactor, 0);
    assert.equal(material.polygonOffsetUnits, 0);
    assert.equal(material.forceSinglePass, true);
    assert.equal(material.transparent, true);
    assert.equal(material.opacity, 0.52);
    assert.equal(material.color.getHexString(), color.slice(1));
    material.dispose();
  }
});

test("legacy material depth, sidedness and transparency stay unchanged", () => {
  const proxy = createMasterPlanOcclusionMaterial();
  assert.equal(proxy.transparent, true);
  assert.equal(proxy.opacity, 0);
  assert.equal(proxy.depthWrite, true);
  const fill = createMasterPlanHighlightFillMaterial("#4ade80", 0.42);
  assert.equal(fill.side, DoubleSide);
  assert.equal(fill.depthFunc, LessEqualDepth);
  assert.equal(fill.polygonOffset, true);
  assert.equal(fill.polygonOffsetFactor, -1);
  assert.equal(fill.polygonOffsetUnits, -1);
  assert.equal(fill.opacity, 0.42);
  proxy.dispose();
  fill.dispose();
});

test("AIRA stopped highlights never upscale a sub-native canvas, including mobile and Safari profiles", () => {
  for (const tier of ["standard", "constrained", "low"] as const) {
    for (const touchProfile of ["desktop", "tablet", "mobile"] as const) {
      const idle = getAiraMasterPlanCanvasDpr({ tier, touchProfile, isMoving: false });
      assert.equal(idle[0], 1);
      assert(idle[1] >= 1 && idle[1] <= 1.5);
      assert.deepEqual(getAiraMasterPlanCanvasDpr({ tier, touchProfile, isMoving: true }), [0.5, 0.75]);
    }
  }
  assert.deepEqual(getAiraMasterPlanCanvasDpr({ tier: "standard", touchProfile: "mobile", isMoving: false }), [1, 1.25]);
});

test("the supplied AIRA facade winding supports front-only highlights at all four camera stops", async () => {
  const bytes = readFileSync(`public/${calibration.modelAssetKey.replace(/^local:/, "")}`);
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const meshes: Mesh[] = [];
  const proxy = createMasterPlanOcclusionMaterial(true);
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.material = proxy;
    meshes.push(object);
  });
  scene.scale.setScalar(1000);
  scene.updateMatrixWorld(true);
  const basis = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  const raycaster = new Raycaster();
  for (const stop of calibration.cameraStops) {
    const r = stop.rotationDegrees;
    const maxRotation = new Quaternion().setFromEuler(new Euler(r.x * Math.PI / 180, r.y * Math.PI / 180, r.z * Math.PI / 180, "ZYX"));
    const camera = new PerspectiveCamera(2 * Math.atan(Math.tan(calibration.horizontalFovDegrees * Math.PI / 360) / (16 / 9)) * 180 / Math.PI, 16 / 9, 100, 500000);
    applyMasterPlanCameraProjection(camera, { fov: camera.fov, verticalTiltDegrees: calibration.verticalTiltDegrees });
    camera.position.set(stop.position.x, stop.position.z, -stop.position.y);
    camera.quaternion.setFromRotationMatrix(basis.clone().multiply(new Matrix4().makeRotationFromQuaternion(maxRotation)).multiply(basis.clone().invert()))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
    camera.updateMatrixWorld(true);
    let checked = 0;
    for (let y = -0.8; y <= 0.8; y += 0.08) for (let x = -0.4; x <= 0.4; x += 0.04) {
      raycaster.setFromCamera(new Vector2(x, y), camera);
      proxy.side = DoubleSide;
      const visible = raycaster.intersectObjects(meshes, false)[0];
      if (!visible) continue;
      proxy.side = FrontSide;
      const front = raycaster.intersectObjects(meshes, false)[0];
      assert(front, `${stop.name}: visible facade vanished`);
      assert.equal(front.object, visible.object);
      assert(Math.abs(front.distance - visible.distance) < 1e-7, `${stop.name}: must retain the closest surface`);
      checked++;
    }
    assert(checked > 50, `${stop.name}: insufficient visible-facade samples`);
  }
  proxy.dispose();
});

test("the stage enables the AIRA-only prepass, material and anti-aliasing policies", () => {
  const stage = readFileSync("components/MasterPlanFrameHoverStage.tsx", "utf8");
  assert.match(stage, /const visibleSurfaceOnly = masterPlanConfig\?\.inventorySource === "aira"/);
  assert.match(stage, /antialias: isAiraMasterPlan/);
  assert.match(stage, /getAiraMasterPlanCanvasDpr\(/);
  assert.equal(stage.match(/visibleSurfaceOnly=\{visibleSurfaceOnly\}/g)?.length, 3);
  assert.match(stage, /getHighlightFillMaterial\([\s\S]*?meshData.palette.fillOpacity,\s*visibleSurfaceOnly/);
});
