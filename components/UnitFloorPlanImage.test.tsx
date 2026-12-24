import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import UnitFloorPlanImage from "./UnitFloorPlanImage";

const plan = {
  floorPlanImage: "/unit-plans/aira/v1/flat-101.avif",
  floorPlanPreviewImage: "/unit-plans/aira/v1/preview/flat-101.avif",
  floorPlanSourcePath: "Aira - 8K PNG/Aira - Flat 101.png",
};
test("cards use the lightweight AVIF without darkening the supplied colours", () => {
  const html = renderToStaticMarkup(createElement(UnitFloorPlanImage, {
    plan, alt: "101 floor plan", sizes: "340px", className: "object-contain mix-blend-multiply",
  }));
  assert.match(html, /src="\/unit-plans\/aira\/v1\/preview\/flat-101.avif"/);
  assert.match(html, /mix-blend-normal/);
  assert.doesNotMatch(html, /mix-blend-multiply/);
  assert.match(html, /data-unit-plan-rotation="0"/);
});
test("enlargement also requests the lightweight AIRA preview", () => {
  const html = renderToStaticMarkup(createElement(UnitFloorPlanImage, {
    plan, fullResolution: true, alt: "101 enlarged floor plan", sizes: "96vw",
  }));
  assert.match(html, /src="\/unit-plans\/aira\/v1\/preview\/flat-101.avif"/);
  assert.match(html, /loading="eager"/);
  assert.doesNotMatch(html, /src="\/unit-plans\/aira\/v1\/flat-101.avif"/);
});

test("existing non-AIRA artwork retains its original blend treatment", () => {
  const html = renderToStaticMarkup(createElement(UnitFloorPlanImage, {
    plan: { floorPlanImage: "/legacy-plan.avif", floorPlanSourcePath: "legacy-plan.png" },
    alt: "Existing floor plan", className: "object-contain mix-blend-multiply", sizes: "340px",
  }));
  assert.match(html, /mix-blend-multiply/);
});
