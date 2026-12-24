import assert from "node:assert/strict";
import test from "node:test";
import { getMappedApartments, resolveMappedApartment } from "./floor-plan-mapping";
import { getUnitPlanPresentation } from "./unit-plan-presentation";
import { resolveLatestUnitPlan } from "./unit-plan-assets";

test("only the six C-01 upper odd residences use the approved 3 BHK artwork", () => {
  const expected = ["C-301", "C-501", "C-701", "C-901", "C-1101", "C-1401"];
  const replacement = resolveLatestUnitPlan("A", "05", "Third+Odd")!;
  const changed: string[] = [];
  for (const apartment of getMappedApartments()) {
    const view = getUnitPlanPresentation(apartment);
    if (expected.includes(apartment.unitLabel)) {
      assert.equal(apartment.bhk, 3);
      assert.equal(view.image, replacement.image);
      assert.equal(view.label?.text, "FLAT-01");
      assert.equal(view.label.viewBox, "0 0 2048 1271");
      changed.push(apartment.unitLabel);
    } else {
      assert.equal(view.image, apartment.floorPlanImage);
      assert.equal(view.label, null);
    }
  }
  assert.deepEqual(changed, expected);
});

test("legacy floor 13 retains the corrected physical odd-floor plan", () => {
  const plan = resolveMappedApartment({ tower: "C", flatNumber: "01", floor: 13 })!;
  assert.equal(getUnitPlanPresentation(plan).label?.text, "FLAT-01");
});

test("stale source metadata can still be identified by its exact CDN filename", () => {
  const plan = resolveMappedApartment({ tower: "C", flatNumber: "01", floor: 11 })!;
  assert.equal(getUnitPlanPresentation({ ...plan, floorPlanSourcePath: "" }).label?.text, "FLAT-01");
  assert.equal(getUnitPlanPresentation({ floorPlanImage: "/unrelated%bad.png", floorPlanSourcePath: "" }).label, null);
});

test("AIRA cards and enlarged views use compressed previews, including stale native URLs", () => {
  const plan = {
    floorPlanImage: "/unit-plans/aira/v1/flat-101.avif",
    floorPlanPreviewImage: "/unit-plans/aira/v1/preview/flat-101.avif",
    floorPlanSourcePath: "Aira - 8K PNG/Aira - Flat 101.png",
  };
  assert.equal(getUnitPlanPresentation(plan).image, plan.floorPlanPreviewImage);
  assert.equal(getUnitPlanPresentation(plan, true).image, plan.floorPlanPreviewImage);
  assert.equal(getUnitPlanPresentation(plan).label, null);
});

test("non-AIRA enlarged views retain their original full-resolution behaviour", () => {
  const plan = {
    floorPlanImage: "/legacy-plan.avif",
    floorPlanPreviewImage: "/legacy-preview.avif",
    floorPlanSourcePath: "legacy-plan.png",
  };
  assert.equal(getUnitPlanPresentation(plan).image, plan.floorPlanPreviewImage);
  assert.equal(getUnitPlanPresentation(plan, true).image, plan.floorPlanImage);
});
