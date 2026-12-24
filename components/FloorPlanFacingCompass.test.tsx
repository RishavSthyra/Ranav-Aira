import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import FloorPlanFacingCompass from "./FloorPlanFacingCompass";
import type { InventoryFacing } from "@/types/inventory";

const bearings: [InventoryFacing, number][] = [
  ["North", 0],
  ["East", 90],
  ["South", 180],
  ["West", 270],
];

for (const [facing, bearing] of bearings) {
  test(`points toward ${facing} and announces the unit's facing`, () => {
    const html = renderToStaticMarkup(
      createElement(FloorPlanFacingCompass, { facing }),
    );
    assert.match(html, new RegExp(`aria-label="Unit faces ${facing}"`));
    assert.match(html, new RegExp(`transform="rotate\\(${bearing} 50 50\\)"`));
    assert.match(html, new RegExp(`data-facing-needle="${facing}"`));
    assert.match(html, new RegExp(`>${facing} facing</p>`));
    assert.match(html, new RegExp(`>${facing[0]}</text>`));
    assert.equal((html.match(/<text\b/g) ?? []).length, 1);
    assert.doesNotMatch(html, /Not to scale|Unit facing|rounded-2xl|backdrop-blur|bg-\[/);
  });
}
