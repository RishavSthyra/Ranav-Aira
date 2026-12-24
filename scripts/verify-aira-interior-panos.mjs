import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const input = path.join(root, "Interior Panos 12k");
const output = path.join(root, "public", "Interior Panos 12k");
const sourceFiles = fs.readdirSync(input, { recursive: true })
  .filter(file => /\.(png|jpe?g|webp)$/i.test(file)).sort();
assert.equal(sourceFiles.length, 62, "Expected all four supplied AIRA unit sets");
const groups = {};
const decodeQueue = [];
let outputBytes = 0;
let sourceBytes = 0;
let tiles = 0;
let previews = 0;
let metadata = 0;

for (const file of sourceFiles) {
  // Preserve every ancestor and the original pano basename. These filenames do
  // not use any of the generator's legacy PANO/F-frame normalization patterns.
  const relative = path.join(path.dirname(file), path.parse(file).name);
  const folder = path.join(output, relative);
  const sourcePath = path.join(input, file);
  const sourceStat = fs.statSync(sourcePath);
  sourceBytes += sourceStat.size;
  groups[path.dirname(file)] = (groups[path.dirname(file)] ?? 0) + 1;
  const sourceMeta = await sharp(sourcePath).metadata();
  assert.equal(sourceMeta.width, 12288, file);
  assert.equal(sourceMeta.height, 6144, file);
  const metaPath = path.join(folder, "meta.json");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  assert.deepEqual(meta, {
    width: 12288, height: 6144, cols: 16, rows: 8, tileWidth: 768,
    tileHeight: 768, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
  }, relative);
  outputBytes += fs.statSync(metaPath).size;
  metadata++;
  const tileFolder = path.join(folder, "tiles");
  const names = fs.readdirSync(tileFolder);
  assert.equal(names.length, 128, `Missing/extra/unfinished tile in ${relative}`);
  for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) {
    const tilePath = path.join(tileFolder, `tile_${col}_${row}.jpg`);
    assert(names.includes(path.basename(tilePath)));
    const stat = fs.statSync(tilePath);
    assert(stat.size > 0);
    outputBytes += stat.size;
    decodeQueue.push({ file: tilePath, width: 768, height: 768, tile: true });
    tiles++;
  }
  const previewPath = path.join(folder, "preview.jpg");
  outputBytes += fs.statSync(previewPath).size;
  decodeQueue.push({ file: previewPath, width: 2000, height: 1000, tile: false });
  previews++;
}

sharp.concurrency(1);
for (let index = 0; index < decodeQueue.length; index += 4) {
  await Promise.all(decodeQueue.slice(index, index + 4).map(async item => {
    const meta = await sharp(item.file).metadata();
    assert.equal(meta.format, "jpeg", item.file);
    assert.equal(meta.width, item.width, item.file);
    assert.equal(meta.height, item.height, item.file);
    if (item.tile) assert.equal(meta.chromaSubsampling, "4:4:4", item.file);
    await sharp(item.file, { failOn: "warning" }).raw().toBuffer();
  }));
}

const report = { sourceDirectory: "Interior Panos 12k", outputDirectory: "public/Interior Panos 12k",
  groups, panoramas: sourceFiles.length, tiles, previews, metadata,
  files: tiles + previews + metadata, sourceBytes, outputBytes,
  resolution: [12288, 6144], grid: [16, 8], tileSize: 768,
  tileFormat: "jpg", tileQuality: 95, tileChroma: "4:4:4", allOutputImagesDecoded: true };
const reportPath = path.join(root, "output", "aira-interior-panos-verification.json");
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
