import assert from "node:assert/strict";
import test from "node:test";
import assets from "../data/unit-plan-assets.json";
import { getInteriorMinimapLayout, toDisplayedMinimapPosition, toSourceMinimapPosition } from "./interior-minimap-layout";

test("portrait minimaps rotate clockwise; landscape and square plans stay unchanged", () => {
  assert.deepEqual(getInteriorMinimapLayout(800, 2000), { rotateClockwise: true, aspectRatio: 2.5 });
  assert.deepEqual(getInteriorMinimapLayout(2000, 800), { rotateClockwise: false, aspectRatio: 2.5 });
  assert.deepEqual(getInteriorMinimapLayout(1000, 1000), { rotateClockwise: false, aspectRatio: 1 });
  for (const asset of assets.assets) {
    const layout = getInteriorMinimapLayout(asset.width, asset.height);
    assert(layout.aspectRatio >= 1, asset.source);
    assert.equal(layout.rotateClockwise, asset.height > asset.width);
  }
});

test("rotated POIs follow the image corners and calibration drags map back to source coordinates", () => {
  const corners = [
    [{ left: 0, top: 0 }, { left: 100, top: 0 }],
    [{ left: 100, top: 0 }, { left: 100, top: 100 }],
    [{ left: 100, top: 100 }, { left: 0, top: 100 }],
    [{ left: 0, top: 100 }, { left: 0, top: 0 }],
  ];
  for (const [source, displayed] of corners) {
    assert.deepEqual(toDisplayedMinimapPosition(source, true), displayed);
    assert.deepEqual(toSourceMinimapPosition(displayed, true), source);
  }
  const source = { left: 28.125, top: 67.75 };
  for (const rotated of [true, false]) {
    assert.deepEqual(toSourceMinimapPosition(toDisplayedMinimapPosition(source, rotated), rotated), source);
  }
  assert.deepEqual(toDisplayedMinimapPosition(source, false), source);
});
