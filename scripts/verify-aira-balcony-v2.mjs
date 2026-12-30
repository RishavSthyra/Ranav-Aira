import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const input = process.argv[2];
assert(input, "Pass the replacement Final PNG directory");
const wait = process.argv.includes("--wait");
const catalog = JSON.parse(await fs.readFile("data/aira-balcony-panos-v2.json", "utf8"));
const output = "public/aira-balcony-panos-v2";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const files = [];
let decoded = 0, cropComparisons = 0, previewComparisons = 0;
sharp.concurrency(1);
sharp.cache(false);
async function readComplete(file) {
  const deadline = Date.now() + (wait ? 30 * 60 * 1000 : 0);
  for (;;) {
    try { return await fs.readFile(file); }
    catch (error) {
      if (error.code !== "ENOENT" || Date.now() >= deadline) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}
async function record(panoId, relative) {
  const bytes = await fs.readFile(path.join(output, panoId, relative));
  files.push({ path: `${panoId}/${relative}`, bytes: bytes.length, sha256: hash(bytes) });
  return bytes;
}
for (const [index, pano] of catalog.panoramas.entries()) {
  const folder = path.join(output, pano.panoId);
  await readComplete(path.join(folder, "meta.json")); // Generator writes this only after all tiles finish.
  const meta = JSON.parse((await record(pano.panoId, "meta.json")).toString("utf8"));
  assert.deepEqual(meta, { width: 8640, height: 4320, cols: 16, rows: 8,
    tileWidth: 540, tileHeight: 540, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg" });
  assert.equal((await fs.readdir(path.join(folder, "tiles"))).length, 128, pano.panoId);
  const names = ["preview.jpg", ...Array.from({ length: 128 }, (_, i) => `tiles/tile_${i % 16}_${Math.floor(i / 16)}.jpg`)];
  for (let start = 0; start < names.length; start += 8) {
    await Promise.all(names.slice(start, start + 8).map(async file => {
      const bytes = await record(pano.panoId, file);
      const metadata = await sharp(bytes).metadata();
      assert.deepEqual([metadata.format, metadata.width, metadata.height],
        ["jpeg", file === "preview.jpg" ? 2000 : 540, file === "preview.jpg" ? 1000 : 540], `${pano.panoId}/${file}`);
      await sharp(bytes).raw().toBuffer(); decoded++;
    }));
  }
  if (pano.renderVersion === 2) {
    const original = await fs.readFile(path.join(input, pano.file));
    const { data, info } = await sharp(original, { limitInputPixels: false }).raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height, info.channels], [8640, 4320, 3], pano.file);
    const raw = { width: info.width, height: info.height, channels: info.channels };
    for (const [col, row] of [[0, 0], [15, 0], [8, 4], [0, 7], [15, 7]]) {
      const expected = await sharp(data, { raw }).extract({ left: col * 540, top: row * 540, width: 540, height: 540 })
        .jpeg({ quality: 95, chromaSubsampling: "4:4:4", mozjpeg: false }).toBuffer();
      const actual = await fs.readFile(path.join(folder, "tiles", `tile_${col}_${row}.jpg`));
      assert(expected.equals(actual), `Wrong image/crop/encoding: ${pano.file} tile ${col},${row}`);
      cropComparisons++;
    }
    const expectedPreview = await sharp(data, { raw }).resize({ width: 2000, withoutEnlargement: true })
      .jpeg({ quality: 90 }).toBuffer();
    assert(expectedPreview.equals(await fs.readFile(path.join(folder, "preview.jpg"))), `Wrong preview: ${pano.file}`);
    previewComparisons++;
  }
  if ((index + 1) % 10 === 0) console.log(`Verified ${index + 1}/${catalog.panoramas.length}: all JPEGs decoded, source crops checked`);
}
const folders = (await fs.readdir(output, { withFileTypes: true })).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
assert.deepEqual(folders, catalog.panoramas.map(pano => pano.panoId).sort());
const retained = JSON.parse(await readComplete("output/aira-balconies-v2/retained-cloud-files.json"));
const byPath = new Map(files.map(file => [file.path, file]));
for (const file of retained.files) assert.deepEqual(byPath.get(file.path), { path: file.path, bytes: file.bytes, sha256: file.sha256 });
const result = { panoramas: catalog.panoramas.length, units: 60, replacementImages: 188, retainedCloudImages: 2,
  tiles: 190 * 128, previews: 190, metadataFiles: 190, files: files.length,
  totalBytes: files.reduce((total, file) => total + file.bytes, 0), allJpegsFullyDecoded: decoded,
  sourceCropComparisons: cropComparisons, sourcePreviewComparisons: previewComparisons, retainedCloudFilesMatched: retained.files.length };
assert.equal(result.files, 24700);
assert.equal(decoded, 190 * 129);
assert.equal(cropComparisons, 188 * 5);
await fs.mkdir("output/aira-balconies-v2", { recursive: true });
await fs.writeFile("output/aira-balconies-v2/verification.json", JSON.stringify(result, null, 2) + "\n");
await fs.writeFile("output/aira-balconies-v2/upload-manifest.json", JSON.stringify({ ...result, objects: files.sort((a, b) => a.path.localeCompare(b.path)) }, null, 2));
console.log(JSON.stringify(result, null, 2));
