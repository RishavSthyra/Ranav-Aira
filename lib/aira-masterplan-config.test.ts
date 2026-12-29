import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Euler, Quaternion, Vector3 } from "three";
import calibration from "@/data/aira-masterplan-calibration.json";
import { getAiraMasterPlanConfig } from "./aira-masterplan-config";
import { readGlbNodeAnchors } from "./glb-node-anchors";
import { getOrbitPreviewMasterPlanConfig } from "./master-plan-orbit-preview";
import { AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST, getNearestMasterPlanHotspot } from "./master-plan-hotspots";
import { AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY, AIRA_MASTERPLAN_VIDEO_KEY, AIRA_MASTERPLAN_VIDEO_PATH } from "./aira-masterplan-media";
import { filterSignableAssetKeys } from "./master-plan-asset-keys";

const modelBytes = readFileSync(`public/${calibration.modelAssetKey.replace(/^local:/, "")}`);
const anchors = readGlbNodeAnchors(modelBytes, calibration.dummyAnchors.map(anchor => anchor.name));
const config = getAiraMasterPlanConfig();
const point = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.y, p.z);
const toThreeMm = (p: { x: number; y: number; z: number }) => new Vector3(p.x, p.z, -p.y);

test("all four GLB node origins align to the supplied Max dummy coordinates within 0.001 mm", () => {
  assert.deepEqual(calibration.dummyAnchors.map(anchor => anchor.name), ["dummy_1", "dummy_2", "dummy_003", "dummy_004"]);
  assert.deepEqual(calibration.dummyAnchors[2].position, { x: 1481.534, y: -9745.257, z: 87.884 });
  assert.deepEqual(calibration.dummyAnchors[3].position, { x: 1586.303, y: -10029.076, z: 87.884 });
  const transform = config.towerATransform;
  const quaternion = new Quaternion(...transform.quaternion);
  anchors.forEach((anchor, index) => {
    const actual = point(anchor).applyQuaternion(quaternion).multiplyScalar(transform.scale).add(new Vector3(...transform.position));
    assert(actual.distanceTo(toThreeMm(calibration.dummyAnchors[index].position)) < 0.001);
  });
  assert(Math.abs(transform.scale - 1000) < 0.01, "GLB meter scene space is converted to Max millimeters only once");
  assert.deepEqual(Object.values(config.towerAWorldDummies), calibration.dummyAnchors.map(anchor => {
    const world = toThreeMm(anchor.position);
    return { x: world.x, y: world.y, z: world.z };
  }), "The lower anchors are real points, not duplicates of the upper pair");
});

test("all supplied camera positions/rotations are exact at their zero-based video stop", () => {
  calibration.cameraStops.forEach((stop, index) => {
    const camera = config.frameCameras![stop.frame];
    assert(point(camera.position).distanceTo(toThreeMm(stop.position)) < 1e-8);
    const radians = (n: number) => n * Math.PI / 180;
    const maxEuler = new Euler(radians(stop.rotationDegrees.x), radians(stop.rotationDegrees.y), radians(stop.rotationDegrees.z), "ZYX");
    const maxForward = new Vector3(0, 0, -1).applyEuler(maxEuler);
    const expectedForward = new Vector3(maxForward.x, maxForward.z, -maxForward.y);
    const actualForward = new Vector3(0, 0, -1).applyQuaternion(new Quaternion(...camera.quaternion));
    assert(actualForward.distanceTo(expectedForward) < 1e-8, "Max camera direction is not mirrored or rolled");
    assert.equal(config.hotspots[index].frame, stop.frame + 1);
    assert.deepEqual(config.hotspots[index].camera, camera);
    assert.equal(getNearestMasterPlanHotspot(stop.frame + 1, config.reverseHotspotDirection, config.hotspotFrames), `A${index + 1}`);
  });
});

test("360 interpolated cameras loop continuously with finite, normalized transforms", () => {
  const cameras = config.frameCameras!;
  assert.equal(cameras.length, 360);
  cameras.forEach((camera, index) => {
    assert(Object.values(camera.position).every(Number.isFinite));
    assert(camera.quaternion.every(Number.isFinite));
    assert(Math.abs(new Quaternion(...camera.quaternion).length() - 1) < 1e-8);
    const next = cameras[(index + 1) % cameras.length];
    assert(point(camera.position).distanceTo(point(next.position)) < 70, "No camera position jump at the loop seam/stops");
    assert(new Quaternion(...camera.quaternion).angleTo(new Quaternion(...next.quaternion)) < 0.04);
  });
});

test("AIRA model and cameras retain the cloud replacement/cache timeline without changing other routes", () => {
  assert.equal(config.towerAModelKey, calibration.modelAssetKey);
  assert.equal(config.towerAModelKey, "local:models/Aira-60-Units-and-Dummies4.glb");
  assert.equal(config.towerBModelKey, calibration.modelAssetKey);
  assert.equal(config.scrubVideoKey, AIRA_MASTERPLAN_VIDEO_KEY);
  assert.equal(config.interactionVideoKey, AIRA_MASTERPLAN_VIDEO_KEY);
  assert.equal(config.fallbackImageKey, AIRA_MASTERPLAN_FALLBACK_IMAGE_KEY);
  assert.equal(config.fallbackImageKey, "local:first-frame.avif");
  assert.equal(config.scrubVideoKey, AIRA_MASTERPLAN_VIDEO_PATH);
  assert.match(config.scrubVideoKey, /^https:\/\/cdn\.sthyra\.com\/RANAV\/AIRA\/Videos\/AIRA_360_4K_30fps_scrub_gop3_45mbps_v3\.mp4\?v=/);
  assert.deepEqual(filterSignableAssetKeys([config.scrubVideoKey, config.fallbackImageKey]), [],
    "The public CDN video and matching local preview must never be signed as private keys");
  assert.equal(config.fps, 30);
  assert.equal(config.totalFrames, 360);
  assert.equal(config.debugModel, false);
  assert.equal(config.apartmentPickingMode, "frontmost");
  assert.deepEqual(config.hotspotAllowlist, AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST);
  assert.equal(config.inventorySource, "aira");
  assert.equal(calibration.horizontalFovDegrees, 75);
  assert.equal(config.frameCameras![0].fov, 75);
  assert(config.frameCameras!.every(camera => camera.fov === 75), "All orbit frames use the replacement video's supplied 75-degree horizontal FOV");
  assert(config.hotspots.every(stop => stop.camera.fov === 75));
  assert(Object.values(config.towerACameras).every(camera => camera.fov === 75));
  assert(Object.values(config.towerBCameras).every(camera => camera.fov === 75));
  const legacy = getOrbitPreviewMasterPlanConfig();
  assert.equal(legacy.towerAModelKey, "local:models/without balcony.glb");
  assert.equal(legacy.reverseHotspotDirection, true);
  assert.equal(legacy.apartmentPickingMode, undefined);
  assert.equal(legacy.hotspotAllowlist, undefined);
  assert.equal(legacy.inventorySource, undefined);
  assert.equal(getAiraMasterPlanConfig({ fov: 72 }).frameCameras![0].fov, 72);
});

test("missing/ambiguous or invalid GLB anchors fail explicitly instead of using stale calibration", () => {
  assert.throws(() => readGlbNodeAnchors(modelBytes, ["missing_dummy"]), /Missing GLB anchor/);
  assert.throws(() => readGlbNodeAnchors(new Uint8Array(20), ["dummy_1"]), /Expected a complete GLB/);
  assert.throws(() => getOrbitPreviewMasterPlanConfig({ modelDummyAnchors: [anchors[0], anchors[0]] }), /distinct/);
});

test("manual vertical tilt preserves decimals across all cameras without changing calibration", () => {
  assert(config.frameCameras!.every(camera => camera.verticalTiltDegrees === calibration.verticalTiltDegrees),
    "The persisted JSON value is applied to every frame");
  assert(getAiraMasterPlanConfig({ verticalTiltDegrees: 0 }).frameCameras!.every(camera => camera.verticalTiltDegrees === 0),
    "An explicit neutral override works even after editing the JSON");
  assert(getOrbitPreviewMasterPlanConfig().frameCameras!.every(camera => camera.verticalTiltDegrees === undefined),
    "The legacy route remains unchanged");
  for (const tilt of [0.05, -0.05, 0.0012345]) {
    const adjusted = getAiraMasterPlanConfig({ verticalTiltDegrees: tilt });
    assert.deepEqual(adjusted.towerATransform, config.towerATransform);
    assert.deepEqual(adjusted.towerBTransform, config.towerBTransform);
    assert.deepEqual(adjusted.hotspotFrames, config.hotspotFrames);
    assert.equal(adjusted.scrubVideoKey, config.scrubVideoKey);
    assert.equal(adjusted.fps, config.fps);
    assert.equal(adjusted.totalFrames, config.totalFrames);
    adjusted.frameCameras!.forEach((camera, index) => {
      assert.deepEqual(camera, { ...config.frameCameras![index], verticalTiltDegrees: tilt });
    });
    assert(adjusted.hotspots.every(stop => stop.camera.verticalTiltDegrees === tilt));
    assert(Object.values(adjusted.towerACameras).every(camera => camera.verticalTiltDegrees === tilt));
    assert(Object.values(adjusted.towerBCameras).every(camera => camera.verticalTiltDegrees === tilt));
  }
  assert.throws(() => getAiraMasterPlanConfig({ verticalTiltDegrees: NaN }), /vertical tilt/);
  assert.throws(() => getAiraMasterPlanConfig({ verticalTiltDegrees: 46 }), /vertical tilt/);
});

test("four-point calibration rejects swapped lower anchors and keeps debug offsets opt-in", () => {
  const [a, b, c, d] = calibration.dummyAnchors.map(anchor => ({
    x: anchor.position.x / 1000, y: anchor.position.y / 1000, z: anchor.position.z / 1000,
  }));
  const cameraStops = calibration.cameraStops.map(stop => ({ ...stop, position: {
    x: stop.position.x / 1000, y: stop.position.y / 1000, z: stop.position.z / 1000,
  } }));
  assert.throws(() => getOrbitPreviewMasterPlanConfig({
    modelDummyAnchors: [anchors[0], anchors[1], anchors[2], anchors[3]],
    maxMetersCalibration: { cameraStops, dummyAnchors: [a, b, d, c] },
  }), /dummy alignment differs/);
  const adjusted = getAiraMasterPlanConfig({ modelOffset: { x: 5, y: -10, z: 15 } });
  adjusted.towerATransform.position.forEach((position, index) =>
    assert(Math.abs(position - config.towerATransform.position[index] - [5, -10, 15][index]) < 1e-8));
  assert.deepEqual(adjusted.frameCameras, config.frameCameras, "Debug model adjustments never change video camera poses");
});

function jsonGlb(document: unknown) {
  const json = Buffer.from(JSON.stringify(document));
  const length = Math.ceil(json.length / 4) * 4;
  const bytes = Buffer.alloc(20 + length, 0x20);
  bytes.writeUInt32LE(0x46546c67, 0);
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(length, 12);
  bytes.writeUInt32LE(0x4e4f534a, 16);
  json.copy(bytes, 20);
  return bytes;
}

test("anchor reader applies nested parent transforms, not mesh bounds or local-only positions", () => {
  const bytes = jsonGlb({ scenes: [{ nodes: [0] }], nodes: [
    { translation: [2, 3, 4], scale: [2, 2, 2], children: [1] },
    { name: "dummy_1", translation: [1, 2, 3] },
  ] });
  assert.deepEqual(readGlbNodeAnchors(bytes, ["dummy_1"]), [{ x: 4, y: 7, z: 10 }]);
  const ambiguous = jsonGlb({ scenes: [{ nodes: [0, 1] }], nodes: [
    { name: "dummy_1" }, { name: "dummy_1" },
  ] });
  assert.throws(() => readGlbNodeAnchors(ambiguous, ["dummy_1"]), /Ambiguous GLB anchor/);
  const truncated = bytes.subarray(0, bytes.length - 4);
  assert.throws(() => readGlbNodeAnchors(truncated, ["dummy_1"]), /complete GLB/);
});
