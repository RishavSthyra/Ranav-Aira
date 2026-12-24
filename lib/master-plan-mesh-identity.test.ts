import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import calibration from "../data/aira-masterplan-calibration.json";
import { correctMasterPlanMeshName, getAiraMasterPlanMeshIdentity } from "./master-plan-mesh-identity";

test("Block B G03 and 303 remain different pick/highlight identities", () => {
  assert.equal(correctMasterPlanMeshName("g_B_03_G03_Wall_1"), "g_B_03_303_Wall");
  for (const name of ["g_B_03_G03_Wall", "g_B_03_G03_Balcony_1", "g_A_03_G03_Wall_1", "g_B_03_1303_Wall"]) {
    assert.equal(correctMasterPlanMeshName(name), name);
  }
});

test("AIRA level/unit mesh labels retain exact floor and flat identities", () => {
  assert.equal(getAiraMasterPlanMeshIdentity("L01 U01 | Facade details001"), "Tower_A_01_101");
  assert.equal(getAiraMasterPlanMeshIdentity("L12_U05_|_Balcony_glass_rail001"), "Tower_A_12_1205");
  for (const name of ["L00 Common | Wall", "L13 U01 | Wall", "L01 U06 | Wall", "dummy_1", "Object14661"]) {
    assert.equal(getAiraMasterPlanMeshIdentity(name), null);
  }
});

test("earlier GLB retains its 56 labelled flats without inventing the four unlabelled groups", () => {
  const data = fs.readFileSync("public/models/GLB WITH DUMMIES.glb");
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  const ids = new Set(gltf.nodes.map((node: { name?: string }) => getAiraMasterPlanMeshIdentity(node.name ?? "")).filter(Boolean));
  assert.equal(ids.size, 56);
  const missing = [];
  for (let floor = 1; floor <= 12; floor++) for (let unit = 1; unit <= 5; unit++) {
    if (!ids.has(`Tower_A_${String(floor).padStart(2, "0")}_${floor * 100 + unit}`)) missing.push(floor * 100 + unit);
  }
  assert.deepEqual(missing, [404, 704, 804, 904]);
});

test("corrected AIRA export maps all 60 explicit unit names, including the four previously missing labels", () => {
  const data = fs.readFileSync(`public/${calibration.modelAssetKey.replace(/^local:/, "")}`);
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  const ids = gltf.nodes.map((node: { name?: string }) => getAiraMasterPlanMeshIdentity(node.name ?? "")).filter(Boolean);
  assert.equal(ids.length, 60);
  assert.equal(new Set(ids).size, 60);
  assert.equal(gltf.meshes.length, 64);
  assert(calibration.dummyAnchors.every(anchor => gltf.nodes.some((node: { name?: string }) => node.name === anchor.name)));
  for (let floor = 1; floor <= 12; floor++) for (let unit = 1; unit <= 5; unit++) {
    assert(ids.includes(`Tower_A_${String(floor).padStart(2, "0")}_${floor * 100 + unit}`));
  }
  for (const name of ["Floor_01_Unit_201", "Floor_00_Unit_001", "Floor_13_Unit_1301", "Floor_01_Unit_106", "Floor_01_Unit_101_extra", ...calibration.dummyAnchors.map(anchor => anchor.name)]) {
    assert.equal(getAiraMasterPlanMeshIdentity(name), null);
  }
  assert(data.length < 520_000, "Keep the supplied four-dummy proxy model below 520 KB");
});

test("shipped model has separate ground and third-floor walls after correction", () => {
  const data = fs.readFileSync("public/models/without balcony.glb");
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
  const walls = gltf.nodes.filter((node: { name: string }) => /^g B_03_G03_Wall/.test(node.name));
  assert.equal(walls.length, 2);
  const identities = walls.map((node: { name: string }) => correctMasterPlanMeshName(node.name).replaceAll(" ", "_"));
  assert.deepEqual(identities.sort(), ["g_B_03_303_Wall", "g_B_03_G03_Wall"]);
});
