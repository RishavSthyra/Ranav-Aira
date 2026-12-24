import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { AIRA_EXTERIOR_PANO_BASE_PATH, getAiraExteriorPanoFolder } from "./aira-assets";

test("V1 maps all 51 supplied folders one-to-one", () => {
  assert.equal(AIRA_EXTERIOR_PANO_BASE_PATH, "https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v1");
  assert.equal(getAiraExteriorPanoFolder(0), "exterior panos.00000");
  assert.equal(getAiraExteriorPanoFolder(4), "exterior panos.00004");
  assert.equal(getAiraExteriorPanoFolder(5), "exterior panos.00005");
  assert.equal(getAiraExteriorPanoFolder(11), "exterior panos.00011");
  assert.equal(getAiraExteriorPanoFolder(12), "exterior panos.00012");
  assert.equal(getAiraExteriorPanoFolder(50), "exterior panos.00050");
  const supplied = readdirSync("public/exterior-panos-v1", { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const mapped = Array.from({ length: 51 }, (_, frame) => getAiraExteriorPanoFolder(frame)).sort();
  assert.equal(new Set(mapped).size, 51);
  assert.deepEqual(mapped, supplied);
  for (const frame of [-1, 51, NaN, 1.5]) assert.throws(() => getAiraExteriorPanoFolder(frame), RangeError);
});

test("viewer loading/minimap mode and clubhouse doorway detection follow the active asset set", () => {
  const viewer = readFileSync("components/tour/ExteriorPanoWalkthrough.tsx", "utf8");
  const pointer = readFileSync("lib/exterior-tour/ground-pointer.ts", "utf8");
  for (const source of [viewer, pointer]) {
    assert(source.includes("=== AIRA_EXTERIOR_PANO_BASE_PATH"));
    assert.doesNotMatch(source, /\/exterior-panos-v[12]/);
  }
});
