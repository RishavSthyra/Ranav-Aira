import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { BoxGeometry, Euler, Matrix4, Mesh, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import calibration from "../data/aira-masterplan-calibration.json";
import { getExpandedMasterPlanHighlightMatrix } from "./master-plan-highlight-transform";
import { getAiraMasterPlanMeshIdentity } from "./master-plan-mesh-identity";

test("outline expansion keeps an off-origin flat centred with unchanged source geometry", () => {
  const geometry = new BoxGeometry(14, 15, 3).translate(30, -400, 20);
  geometry.computeBoundingBox();
  const centre = geometry.boundingBox!.getCenter(new Vector3());
  const positions = Array.from(geometry.attributes.position.array);
  const matrix = new Matrix4().compose(
    new Vector3(1000, -50, 200),
    new Quaternion().setFromEuler(new Euler(0.3, -0.8, 0.1)),
    new Vector3(2, 3, 4),
  );
  const originalMatrix = matrix.clone();
  for (const scale of [1.0015, 1.002, 1.006, 1.008]) {
    const expanded = getExpandedMasterPlanHighlightMatrix(geometry, matrix, scale);
    const worldCentre = centre.clone().applyMatrix4(matrix);
    assert(centre.clone().applyMatrix4(expanded).distanceTo(worldCentre) < 1e-9);
    const corner = geometry.boundingBox!.max.clone();
    const expected = corner.clone().sub(centre).multiplyScalar(scale).add(centre).applyMatrix4(matrix);
    assert(corner.applyMatrix4(expanded).distanceTo(expected) < 1e-9);
  }
  assert.deepEqual(matrix.elements, originalMatrix.elements);
  assert.deepEqual(Array.from(geometry.attributes.position.array), positions);
});

test("unscaled edges reuse the exact fill matrix and cached expansions respect each mesh pivot", () => {
  const first = new BoxGeometry().translate(20, -400, 5);
  const second = new BoxGeometry().translate(-50, 100, 15);
  const matrix = new Matrix4();
  assert.equal(getExpandedMasterPlanHighlightMatrix(first, matrix, 1), matrix);
  const expanded = getExpandedMasterPlanHighlightMatrix(first, matrix, 1.008);
  assert.equal(getExpandedMasterPlanHighlightMatrix(first, matrix, 1.008), expanded);
  assert.notEqual(getExpandedMasterPlanHighlightMatrix(second, matrix, 1.008), expanded);
  assert.notEqual(getExpandedMasterPlanHighlightMatrix(first, matrix, 1.002), expanded);
  assert.notEqual(getExpandedMasterPlanHighlightMatrix(first, matrix.clone(), 1.008), expanded);
  assert(new Vector3(-50, 100, 15).applyMatrix4(
    getExpandedMasterPlanHighlightMatrix(second, matrix, 1.008),
  ).distanceTo(new Vector3(-50, 100, 15)) < 1e-10);
});

test("all 60 supplied AIRA meshes keep their outline centred on desktop and touch", async () => {
  const bytes = readFileSync(`public/${calibration.modelAssetKey.replace(/^local:/, "")}`);
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.updateMatrixWorld(true);
  let units = 0;
  let previousMaximumDrift = 0;
  scene.traverse(object => {
    if (!(object instanceof Mesh) || !getAiraMasterPlanMeshIdentity(object.name)) return;
    units++;
    object.geometry.computeBoundingBox();
    const centre = object.geometry.boundingBox!.getCenter(new Vector3());
    const worldCentre = centre.clone().applyMatrix4(object.matrixWorld);
    const previous = object.matrixWorld.clone().multiply(new Matrix4().makeScale(1.008, 1.008, 1.008));
    previousMaximumDrift = Math.max(previousMaximumDrift, centre.clone().applyMatrix4(previous).distanceTo(worldCentre));
    for (const scale of [1.002, 1.008]) {
      const expanded = getExpandedMasterPlanHighlightMatrix(object.geometry, object.matrixWorld, scale);
      assert(centre.clone().applyMatrix4(expanded).distanceTo(worldCentre) < 1e-10, object.name);
    }
  });
  assert.equal(units, 60);
  assert(previousMaximumDrift > 0.05, "Fixture reproduces the old off-origin outline displacement");
});
