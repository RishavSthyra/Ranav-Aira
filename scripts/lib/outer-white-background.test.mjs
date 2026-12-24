import assert from "node:assert/strict";
import test from "node:test";
import { removeOuterWhiteBackground } from "./outer-white-background.mjs";

test("removes exterior white but keeps enclosed white rooms and every retained RGB pixel", () => {
  const rgb = Buffer.alloc(7 * 7 * 3, 255);
  for (let y = 1; y <= 5; y++) for (let x = 1; x <= 5; x++) {
    if (x === 1 || x === 5 || y === 1 || y === 5) rgb.set([21, 35, 29], (y * 7 + x) * 3);
  }
  rgb.set([253, 253, 253], (3 * 7 + 3) * 3);
  const { rgba, removedPixels, bounds } = removeOuterWhiteBackground(rgb, 7, 7);
  assert.equal(removedPixels, 24);
  assert.deepEqual(bounds, { left: 1, top: 1, width: 5, height: 5 });
  for (let i = 0; i < 49; i++) {
    if (rgba[i * 4 + 3] === 255) assert.deepEqual(rgba.subarray(i * 4, i * 4 + 3), rgb.subarray(i * 3, i * 3 + 3));
  }
  assert.equal(rgba[(3 * 7 + 3) * 4 + 3], 255);
  assert.equal(rgba[(2 * 7 + 2) * 4 + 3], 255);
});

test("unmattes neutral exterior shadows while preserving coloured details", () => {
  const rgb = Buffer.from([255,255,255, 253,253,253, 255,251,255, 254,254,254]);
  const result = removeOuterWhiteBackground(rgb, 4, 1);
  assert.deepEqual([...result.rgba].filter((_, i) => i % 4 === 3), [0,2,255,0]);
  assert.equal(result.shadowPixels, 1);
  assert.equal(Math.round(result.rgba[4] * 2 / 255 + 255 - 2), 253);
  assert.deepEqual(result.rgba.subarray(8, 11), rgb.subarray(6, 9));
});

test("rejects invalid and all-background images", () => {
  assert.throws(() => removeOuterWhiteBackground(Buffer.alloc(1), 1, 1), /complete/);
  assert.throws(() => removeOuterWhiteBackground(Buffer.alloc(12, 255), 2, 2), /No foreground/);
});
