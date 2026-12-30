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

test("only dummy_01/02 align the existing GLB to the new render within 0.01 mm", () => {
  assert.deepEqual(calibration.dummyAnchors, [
    { name: "dummy_1", sourceName: "dummy_01", position: { x: 147.399, y: -16447.054, z: 44526.661 } },
    { name: "dummy_2", sourceName: "dummy_02", position: { x: 1578.083, y: -5399.782, z: 44221.661 } },
  ]);
  const transform = config.towerATransform;
  const quaternion = new Quaternion(...transform.quaternion);
  anchors.forEach((anchor, index) => {
    const actual = point(anchor).applyQuaternion(quaternion).multiplyScalar(transform.scale).add(new Vector3(...transform.position));
    assert(actual.distanceTo(toThreeMm(calibration.dummyAnchors[index].position)) < 0.01);
  });
  assert(Math.abs(transform.scale - 39370.84708) < 0.00001,
    "Recompute the uniform scale from the new pair, never keep the old 1000x fit");
  const worlds = calibration.dummyAnchors.map(anchor => {
    const world = toThreeMm(anchor.position);
    return { x: world.x, y: world.y, z: world.z };
  });
  assert.deepEqual(Object.values(config.towerAWorldDummies), [worlds[0], worlds[1], worlds[1], worlds[0]],
    "Legacy four-slot debug data repeats the two real anchors; dummy 3/4 never participate");
  assert.deepEqual(config.towerBTransform, transform);
});

test("the four quarter-turn stops retain every confirmed coordinate and rotation", () => {
  assert.equal(calibration.positionUnits, "millimeters");
  assert.equal(calibration.rotationUnits, "degrees");
  assert.deepEqual(calibration.cameraStops.map(({ frame, position, rotationDegrees }) => ({ frame, position, rotationDegrees })), [
    { frame: 0, position: { x: 69762.139, y: -9276.255, z: 32104.416 }, rotationDegrees: { x: 78.917, y: 0, z: 87.069 } },
    { frame: 90, position: { x: -31900.942, y: -74535.798, z: 31699.749 }, rotationDegrees: { x: 82.395, y: 0, z: -10.577 } },
    { frame: 180, position: { x: -97415.719, y: 3983.653, z: 31501.337 }, rotationDegrees: { x: 82.476, y: 0, z: -95.522 } },
    { frame: 270, position: { x: -9848.044, y: 70428.101, z: 33004.025 }, rotationDegrees: { x: 80.211, y: 0, z: 172.818 } },
  ]);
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
  const stops = calibration.cameraStops;
  const largestQuarterTravel = Math.max(...stops.map((stop, index) =>
    point(stop.position).distanceTo(point(stops[(index + 1) % stops.length].position))));
  const maximumStep = largestQuarterTravel / 90 * 1.5;
  cameras.forEach((camera, index) => {
    assert(Object.values(camera.position).every(Number.isFinite));
    assert(camera.quaternion.every(Number.isFinite));
    assert(Math.abs(new Quaternion(...camera.quaternion).length() - 1) < 1e-8);
    const next = cameras[(index + 1) % cameras.length];
    assert(point(camera.position).distanceTo(point(next.position)) < maximumStep, "No camera position jump at the loop seam/stops");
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
  assert.equal(config.fallbackImageKey, "https://cdn.sthyra.com/RANAV/AIRA/Images/360.00000.avif");
  assert.equal(config.scrubVideoKey, AIRA_MASTERPLAN_VIDEO_PATH);
  assert.match(config.scrubVideoKey, /^https:\/\/cdn\.sthyra\.com\/RANAV\/AIRA\/Videos\/AIRA_360_4K_30fps_scrub_gop3_45mbps_v4\.mp4\?v=/);
  assert.deepEqual(filterSignableAssetKeys([config.scrubVideoKey, config.fallbackImageKey]), [],
    "The public CDN video and preview must never be signed as private keys");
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

test("AIRA uses exactly the supplied pair and keeps debug offsets opt-in", () => {
  const [a, b] = calibration.dummyAnchors.map(anchor => ({
    x: anchor.position.x / 1000, y: anchor.position.y / 1000, z: anchor.position.z / 1000,
  }));
  const cameraStops = calibration.cameraStops.map(stop => ({ ...stop, position: {
    x: stop.position.x / 1000, y: stop.position.y / 1000, z: stop.position.z / 1000,
  } }));
  const pairOnly = getOrbitPreviewMasterPlanConfig({
    modelDummyAnchors: [anchors[0], anchors[1]],
    maxMetersCalibration: { cameraStops, dummyAnchors: [a, b] },
  });
  assert.deepEqual(config.towerATransform, pairOnly.towerATransform);
  const adapter = readFileSync("lib/aira-masterplan-config.ts", "utf8");
  assert.match(adapter, /calibration\.dummyAnchors\.length !== 2/);
  assert.doesNotMatch(adapter, /\.slice\(2\)/, "Lower GLB anchors cannot leak into the fit");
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
