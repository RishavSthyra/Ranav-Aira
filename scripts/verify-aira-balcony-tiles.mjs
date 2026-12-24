import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const catalog = JSON.parse(await fs.readFile("data/aira-balcony-panos.json", "utf8"));
const root = "public/aira-balcony-panos-v1";
sharp.concurrency(1);
let tileCount = 0, totalBytes = 0;
const folders = (await fs.readdir(root, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
assert.deepEqual(folders, catalog.panoramas.map(pano => pano.panoId).sort());
for (const [index, pano] of catalog.panoramas.entries()) {
  const folder = path.join(root, pano.panoId);
  const meta = JSON.parse(await fs.readFile(path.join(folder, "meta.json"), "utf8"));
  assert.deepEqual([meta.width, meta.height, meta.cols, meta.rows, meta.tileWidth, meta.tileHeight], [8640, 4320, 16, 8, 540, 540]);
  assert.equal(meta.tileFormat, "jpg"); assert.equal(meta.tileUrl, "tiles/tile_{col}_{row}.jpg");
  const tiles = await fs.readdir(path.join(folder, "tiles"));
  assert.equal(tiles.length, 128);
  const files = ["preview.jpg", ...Array.from({ length: 128 }, (_, number) =>
    `tiles/tile_${number % 16}_${Math.floor(number / 16)}.jpg`)];
  for (let offset = 0; offset < files.length; offset += 8) {
    await Promise.all(files.slice(offset, offset + 8).map(async file => {
      const full = path.join(folder, file), bytes = await fs.readFile(full);
      totalBytes += bytes.length;
      const image = sharp(bytes), metadata = await image.metadata();
      assert.equal(metadata.format, "jpeg", full);
      assert.equal(metadata.width, file === "preview.jpg" ? 2000 : 540, full);
      assert.equal(metadata.height, file === "preview.jpg" ? 1000 : 540, full);
      // Full pixel decode, not just a filename/header or tile-count check.
      await image.raw().toBuffer();
    }));
  }
  totalBytes += (await fs.stat(path.join(folder, "meta.json"))).size;
  tileCount += tiles.length;
  if ((index + 1) % 20 === 0) console.log(`Verified ${index + 1}/${catalog.panoramas.length} panoramas`);
}
const result = { panoramas: folders.length, units: new Set(catalog.panoramas.map(pano => pano.unit)).size,
  tiles: tileCount, previews: folders.length, metadataFiles: folders.length,
  files: tileCount + folders.length * 2, totalBytes, allJpegsFullyDecoded: true };
await fs.mkdir("output/aira-balconies", { recursive: true });
await fs.writeFile("output/aira-balconies/verification.json", JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify(result, null, 2));
