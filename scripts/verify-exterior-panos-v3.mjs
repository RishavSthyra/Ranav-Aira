import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const input = path.join(root, "Exterior_pano_12k_v3");
const output = path.join(root, "public/exterior-pano-v3");
const nodes = JSON.parse(await readFile(path.join(root, "data/TULA Landscape 2026-10-15_pano_walkthrough_data.json"), "utf8"));
const sources = new Set(await readdir(input));
let replacementCount = 0;
let tileCount = 0;
let bytes = 0;

for (const node of nodes) {
  const match = node.id.match(/^PANO_Spline_F(\d+)$/);
  assert(match, `Unexpected node ID: ${node.id}`);
  const frame = match[1].padStart(5, "0");
  const folderName = `PANO.${frame}`;
  const folder = path.join(output, folderName);
  const meta = JSON.parse(await readFile(path.join(folder, "meta.json"), "utf8"));
  const sourceName = `Exterior Pano.${frame}.png`;
  assert(sources.has(sourceName), `${folderName}: replacement source is required`);
  const sourceMeta = await sharp(path.join(input, sourceName)).metadata();
  assert.equal(meta.width, sourceMeta.width, `${folderName}: source width preserved`);
  assert.equal(meta.height, sourceMeta.height, `${folderName}: source height preserved`);
  replacementCount += 1;
  assert.equal(meta.cols, 16);
  assert.equal(meta.rows, 8);
  assert.equal(meta.tileWidth * meta.cols, meta.width);
  assert.equal(meta.tileHeight * meta.rows, meta.height);
  assert.equal(meta.tileFormat, "jpg");
  assert.equal(meta.tileUrl, "tiles/tile_{col}_{row}.jpg");
  const tileDir = path.join(folder, "tiles");
  const files = await readdir(tileDir);
  assert.equal(files.length, 128, `${folderName}: exactly 128 finished tiles`);
  for (let row = 0; row < meta.rows; row += 1) {
    for (let col = 0; col < meta.cols; col += 1) {
      const tilePath = path.join(tileDir, `tile_${col}_${row}.jpg`);
      const size = (await stat(tilePath)).size;
      assert(size > 0, `${tilePath}: empty file`);
      bytes += size;
      tileCount += 1;
      // Decode the corners and centre of every pano, not just JPEG headers.
      if ((col === 0 || col === 15) && (row === 0 || row === 7) || col === 8 && row === 4) {
        const decoded = await sharp(tilePath).raw().toBuffer({ resolveWithObject: true });
        assert.equal(decoded.info.width, meta.tileWidth);
        assert.equal(decoded.info.height, meta.tileHeight);
      }
    }
  }
  const preview = await sharp(path.join(folder, meta.preview)).raw().toBuffer({ resolveWithObject: true });
  assert.equal(preview.info.width / preview.info.height, 2);
}
assert.equal(replacementCount, [...sources].filter((name) => /^Exterior Pano\.\d+\.png$/i.test(name)).length);
assert.equal(replacementCount, nodes.length);
console.log(JSON.stringify({ nodes: nodes.length, replacementCount, tileCount, tileBytes: bytes, status: "PASS" }, null, 2));
