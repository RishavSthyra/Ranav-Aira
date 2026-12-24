import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Box3, DoubleSide, Euler, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3, type Intersection } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import calibration from "../data/aira-masterplan-calibration.json";
import { AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST, MASTER_PLAN_HOTSPOT_KEYS, isApartmentIdAllowedAtHotspot } from "./master-plan-hotspots";
import { applyMasterPlanCameraProjection } from "./master-plan-camera-projection";
import { getAiraMasterPlanMeshIdentity } from "./master-plan-mesh-identity";
import { readGlbNodeAnchors } from "./glb-node-anchors";
import { pickMasterPlanApartment, resolveAiraModelApartmentIds } from "./master-plan-picking";

test("nearest front surface wins over a legacy-allowed rear flat; common surfaces also occlude", () => {
  const front = new Mesh(), rear = new Mesh(), common = new Mesh();
  front.userData.apartmentId = "Tower_A_08_801";
  rear.userData.apartmentId = "Tower_A_12_1204";
  const hit = (object: Mesh, distance: number, normalZ: number): Intersection => ({
    object, distance, point: new Vector3(), face: { a: 0, b: 1, c: 2, normal: new Vector3(0, 0, normalZ), materialIndex: 0 },
  });
  const direction = new Vector3(0, 0, -1);
  const hits = [hit(front, 10, -1), hit(rear, 12, 1)];
  assert.equal(pickMasterPlanApartment(hits, direction, "frontmost"), front.userData.apartmentId);
  assert.equal(pickMasterPlanApartment(hits, direction), rear.userData.apartmentId, "Legacy behavior stays the default");
  assert.equal(pickMasterPlanApartment([hit(common, 9, 1), ...hits], direction, "frontmost"), null);
  assert.equal(pickMasterPlanApartment([], direction, "frontmost"), null);
  assert.equal(isApartmentIdAllowedAtHotspot(front.userData.apartmentId, "A1"), false);
  assert.equal(isApartmentIdAllowedAtHotspot(front.userData.apartmentId, "A1", "frontmost"), true);
  assert.equal(isApartmentIdAllowedAtHotspot("bad-id", "A1", "frontmost"), false);
});

test("actual AIRA front-face rays pick visible units and copied windows retain their physical floor", async () => {
  const bytes = readFileSync("public/models/GLB WITH DUMMIES.glb");
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const ids = resolveAiraModelApartmentIds(scene);
  const meshes: Mesh[] = [];
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.material = new MeshBasicMaterial({ side: DoubleSide });
    const id = ids.get(object.uuid);
    if (id) object.userData.apartmentId = id;
    meshes.push(object);
  });
  // GLB anchors and render points agree at a 1000x scene conversion (covered
  // precisely by aira-masterplan-config.test.ts). Use that raw camera space.
  scene.scale.setScalar(1000);
  scene.updateMatrixWorld(true);
  const stop = calibration.cameraStops[0];
  const rotation = stop.rotationDegrees;
  const basis = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  const max = new Quaternion().setFromEuler(new Euler(rotation.x * Math.PI / 180, rotation.y * Math.PI / 180, rotation.z * Math.PI / 180, "ZYX"));
  const quaternion = new Quaternion().setFromRotationMatrix(basis.clone().multiply(new Matrix4().makeRotationFromQuaternion(max)).multiply(basis.clone().invert()))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
  const camera = new PerspectiveCamera(2 * Math.atan(Math.tan(Math.PI / 6) / (16 / 9)) * 180 / Math.PI, 16 / 9, 100, 500000);
  camera.position.set(stop.position.x, stop.position.z, -stop.position.y);
  camera.quaternion.copy(quaternion);
  camera.updateMatrixWorld(true);
  const raycaster = new Raycaster();
  for (const [x, y, expected] of [[0.15, 0.25, "Tower_A_08_801"], [0.15, 0, "Tower_A_06_601"], [-0.15, 0.25, "Tower_A_08_802"]] as const) {
    raycaster.setFromCamera(new Vector2(x, y), camera);
    const hits = raycaster.intersectObjects(meshes, false);
    const id = pickMasterPlanApartment(hits, raycaster.ray.direction, "frontmost");
    assert.equal(id, expected);
    assert.equal(hits[0].object.userData.apartmentId, id, "The highlighted unit owns the closest visible surface");
  }
  const windows = meshes.filter(mesh => mesh.name.startsWith("L01_U02_|_SD1_balcony_sliding_door_003_34"));
  const copiedWindow = windows.find(mesh => {
    const bounds = new Box3().setFromObject(mesh);
    return bounds.min.y > 160 && bounds.max.y < 240;
  })!;
  assert.equal(getAiraMasterPlanMeshIdentity(copiedWindow.name), "Tower_A_01_102");
  assert.equal(copiedWindow.userData.apartmentId, "Tower_A_02_202", "Copied first-floor name is corrected from labelled wall levels");
  for (let floor = 1; floor <= 12; floor++) {
    assert(windows.some(mesh => mesh.userData.apartmentId === `Tower_A_${String(floor).padStart(2, "0")}_${floor * 100 + 2}`), `Copied windows resolve level ${floor}`);
  }
});

test("a blocked closest flat never falls through to an allowed flat behind it", () => {
  const front = new Mesh(), rear = new Mesh(), common = new Mesh();
  front.userData.apartmentId = "Tower_A_04_403";
  rear.userData.apartmentId = "Tower_A_05_504";
  const hit = (object: Mesh, distance: number): Intersection => ({ object, distance, point: new Vector3() });
  const direction = new Vector3(0, 0, -1);
  const canPick = (id: string) => isApartmentIdAllowedAtHotspot(id, "A2", "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST);
  assert.equal(pickMasterPlanApartment([hit(front, 1), hit(rear, 2)], direction, "frontmost", canPick), null);
  assert.equal(pickMasterPlanApartment([hit(rear, 1), hit(front, 2)], direction, "frontmost", canPick), rear.userData.apartmentId);
  assert.equal(pickMasterPlanApartment([hit(common, 0.5), hit(rear, 1)], direction, "frontmost", canPick), null);
});

test("lightweight 60-unit GLB keeps every flat reachable under the requested per-view restrictions", async () => {
  const bytes = readFileSync(`public/${calibration.modelAssetKey.replace(/^local:/, "")}`);
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  const anchorPositions = readGlbNodeAnchors(bytes, calibration.dummyAnchors.map(anchor => anchor.name));
  scene.updateMatrixWorld(true);
  calibration.dummyAnchors.forEach((anchor, index) => {
    const object = scene.getObjectByName(anchor.name);
    assert(object, `Loaded scene contains ${anchor.name}`);
    const actual = object.getWorldPosition(new Vector3());
    const expected = anchorPositions[index];
    assert(actual.distanceTo(new Vector3(expected.x, expected.y, expected.z)) < 1e-10,
      "Browser loader and server calibration agree after every parent transform");
  });
  const ids = resolveAiraModelApartmentIds(scene);
  assert.equal(ids.size, 60);
  const units: Mesh[] = [];
  const occluders: Mesh[] = [];
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.material = new MeshBasicMaterial({ side: DoubleSide });
    occluders.push(object);
    const id = ids.get(object.uuid);
    if (!id) return;
    assert.equal(id, getAiraMasterPlanMeshIdentity(object.name), "Corrected labels never use inferred floor identities");
    object.userData.apartmentId = id;
    units.push(object);
  });
  scene.scale.setScalar(1000);
  scene.updateMatrixWorld(true);
  const basis = new Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1);
  const cameras = calibration.cameraStops.map(stop => {
    const rotation = stop.rotationDegrees;
    const max = new Quaternion().setFromEuler(new Euler(rotation.x * Math.PI / 180, rotation.y * Math.PI / 180, rotation.z * Math.PI / 180, "ZYX"));
    const horizontalFov = calibration.horizontalFovDegrees * Math.PI / 180;
    const camera = new PerspectiveCamera(2 * Math.atan(Math.tan(horizontalFov / 2) / (16 / 9)) * 180 / Math.PI, 16 / 9, 100, 500000);
    applyMasterPlanCameraProjection(camera, { fov: camera.fov, verticalTiltDegrees: calibration.verticalTiltDegrees });
    camera.position.set(stop.position.x, stop.position.z, -stop.position.y);
    camera.quaternion.setFromRotationMatrix(basis.clone().multiply(new Matrix4().makeRotationFromQuaternion(max)).multiply(basis.clone().invert()))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
    camera.updateMatrixWorld(true);
    return camera;
  });
  const raycaster = new Raycaster();
  const unreachable: string[] = [];
  for (const unit of units) {
    const bounds = new Box3().setFromObject(unit);
    const center = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());
    const selectable = cameras.some((camera, cameraIndex) => {
      const canPick = (id: string) => isApartmentIdAllowedAtHotspot(
        id, MASTER_PLAN_HOTSPOT_KEYS[cameraIndex], "frontmost", AIRA_MASTER_PLAN_HOTSPOT_ALLOWLIST,
      );
      if (!canPick(unit.userData.apartmentId)) return false;
      for (const x of [-0.3, 0, 0.3]) for (const z of [-0.3, 0, 0.3]) {
        const target = center.clone().add(new Vector3(x * size.x, 0, z * size.z));
        const ndc = target.project(camera);
        if (Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1 || Math.abs(ndc.z) > 1) continue;
        raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
        if (pickMasterPlanApartment(raycaster.intersectObjects(occluders, false), raycaster.ray.direction, "frontmost", canPick) === unit.userData.apartmentId) return true;
      }
      return false;
    });
    if (!selectable) unreachable.push(unit.name);
  }
  assert.deepEqual(unreachable, [], "All 60 unit proxies must be reachable without selecting through another flat");
});
