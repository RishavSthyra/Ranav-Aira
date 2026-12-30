import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const input = process.argv[2];
assert(input, "Pass the replacement Final PNG directory as the first argument");
const previous = JSON.parse(await fs.readFile("data/aira-balcony-panos.json", "utf8"));
const byCamera = new Map(previous.panoramas.map(pano => [pano.camera, { ...pano, renderVersion: 1, sourceUnit: pano.unit }]));
const files = (await fs.readdir(input)).filter(file => /\.png$/i.test(file)).sort();
assert.equal(files.length, 188, "The reviewed replacement batch has exactly 188 PNGs");
const supplied = new Set();
const renamed = [];
for (const file of files) {
  const match = /^AIRA_F(\d{2})_UNIT(\d+)_(LEFT-ENTRY|LEFT|RIGHT|BACK|ENTRY)_CAM(\d{3})_360\.png$/.exec(file);
  assert(match, `Unexpected filename: ${file}`);
  const [, floorText, sourceUnit, direction, camera] = match;
  const floor = Number(floorText);
  const stack = Number(sourceUnit) % 100;
  assert(floor >= 1 && floor <= 12 && stack >= 1 && stack <= 5, file);
  const unit = String(floor * 100 + stack);
  // These are explicit naming aliases in the supplied batch, not new floors.
  assert(sourceUnit === unit || (floor === 11 && Number(sourceUnit) === 2000 + stack) ||
    (floor === 12 && Number(sourceUnit) === 3000 + stack), `Ambiguous floor/unit: ${file}`);
  assert(!supplied.has(camera), `Duplicate camera: ${camera}`);
  supplied.add(camera);
  const old = byCamera.get(camera);
  const slot = (Number(camera) - floor) / 12;
  assert(Number.isInteger(slot) && slot >= 0 && slot < 16, file);
  if (old) assert.deepEqual([unit, floor, direction, slot], [old.unit, old.floor, old.direction, old.slot],
    `Replacement must retain its original camera owner: ${file}`);
  else assert.equal(file, "AIRA_F01_UNIT101_LEFT-ENTRY_CAM001_360.png", "Only the reviewed CAM001 may be added");
  const metadata = await sharp(path.join(input, file), { limitInputPixels: false }).metadata();
  assert.deepEqual([metadata.width, metadata.height, metadata.channels, metadata.format], [8640, 4320, 3, "png"], file);
  byCamera.set(camera, { ...old, unit, floor, direction, camera, slot, file,
    panoId: path.parse(file).name, renderVersion: 2, sourceUnit,
    finalFilename: old?.finalFilename ?? `AIRA_F${floorText}_${direction}_CAM${camera}_360.png`,
    originalFilename: old?.originalFilename ?? file });
  if (sourceUnit !== unit) renamed.push({ camera, sourceUnit, unit, floor });
}
const retained = previous.panoramas.filter(pano => !supplied.has(pano.camera));
assert.deepEqual(retained.map(pano => pano.camera).sort(), ["037", "049"]);
const panoramas = [...byCamera.values()].sort((a, b) => Number(a.unit) - Number(b.unit) || a.slot - b.slot);
assert.equal(panoramas.length, 190);
assert.equal(new Set(panoramas.map(pano => pano.unit)).size, 60);
const manifest = { version: 2, source: {
  directory: "Final PNG", replacementImages: files.length,
  legacyIndex: previous.source,
  mapping: "Camera ID, F01-F12 floor tag, direction and stack cross-checked against the original index. F11 UNIT200x aliases existing 110x; F12 UNIT300x aliases existing 120x. Source files are not renamed. CAM001 adds unit 101 slot 0. Missing replacement cameras 037/049 retain their exact original cloud images.",
  unitAliases: renamed,
  retainedLegacyCameras: retained.map(pano => pano.camera),
}, panoramas };
await fs.writeFile("data/aira-balcony-panos-v2.json", JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ replacements: files.length, retainedLegacy: retained.length,
  cameras: panoramas.length, units: 60, aliases: renamed.length }, null, 2));
