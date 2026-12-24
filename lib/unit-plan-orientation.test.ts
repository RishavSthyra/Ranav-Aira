import assert from "node:assert/strict";
import test from "node:test";
import manifest from "../data/unit-plan-assets.json";
import { getMappedApartments } from "./floor-plan-mapping";
import { getUnitPlanRotation, getUnitPlanFrameStyle } from "./unit-plan-orientation";

test("all 48 plans and all 294 apartments preserve the original artwork orientation", () => {
  const expected = Array(48).fill(0);
  assert.equal(manifest.assets.length, expected.length);
  const reviewed = new Map(manifest.assets.map((asset, index) => [asset.source, expected[index]]));
  for (const [source, rotation] of reviewed) {
    assert.equal(getUnitPlanRotation(source), rotation, source);
  }
  const units = getMappedApartments();
  assert.equal(units.length, 294);
  for (const unit of units) {
    assert(reviewed.has(unit.floorPlanSourcePath), unit.unitLabel);
    assert.equal(getUnitPlanRotation(unit.floorPlanSourcePath), reviewed.get(unit.floorPlanSourcePath));
  }
});

test("quarter turns swap the fitting dimensions; half turns do not", () => {
  for (const rotation of [0,90,180,270] as const) {
    const style = getUnitPlanFrameStyle(rotation);
    assert.equal(style.width, rotation % 180 ? "100cqh" : "100%");
    assert.equal(style.height, rotation % 180 ? "100cqw" : "100%");
    assert.equal(style.transform, `translate(-50%, -50%) rotate(${rotation}deg)`);
  }
});

test("unknown artwork is not rotated based on BHK, facing or aspect ratio", () => {
  assert.equal(getUnitPlanRotation("unknown-plan.png"), 0);
});
