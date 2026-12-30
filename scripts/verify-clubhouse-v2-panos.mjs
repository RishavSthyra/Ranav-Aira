import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const input = path.join(root, "CLUBHOUSE NEW LOBBY PANO");
const output = path.join(root, "public/clubhouse-panos-v2");
const cameraFile = "data/RANAV ATRA GROUND FLOOR INTERIOR NEW LOBBY_pano_walkthrough_data.json";
const cameraBytes = await readFile(path.join(root, cameraFile));
const nodes = JSON.parse(cameraBytes.toString("utf8"));
const byFrame = new Map(nodes.map(node => [node.frame, node]));
assert.equal(byFrame.size, nodes.length, "Unique camera frames are required");
assert.equal(new Set(nodes.map(node => node.id)).size, nodes.length);
for (const node of nodes) {
  assert.equal(node.id, `CLUBHOUSE_PANO_01_F${String(node.frame).padStart(4, "0")}`);
  assert([node.x, node.y, node.z, node.yaw, node.pitch, node.roll].every(Number.isFinite));
}

async function listFiles(directory, relative = "") {
  const files = [];
  for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
    const file = path.join(relative, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(directory, file));
    else if (entry.isFile()) files.push(file);
  }
  return files;
}
const sourceFiles = (await listFiles(input)).filter(file => /\.(png|jpe?g|webp)$/i.test(file))
  .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
assert(sourceFiles.length > 0, "No replacement clubhouse renders found");
const manifest = [];
const mapping = [];
const suppliedFrames = new Set();
let sourceBytes = 0;
let decodedImages = 0;
let exactCropComparisons = 0;
sharp.concurrency(1);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const slash = value => value.split(path.sep).join("/");

async function record(relative) {
  const bytes = await readFile(path.join(output, relative));
  manifest.push({ path: slash(relative), bytes: bytes.length, sha256: hash(bytes) });
  return bytes;
}

for (const source of sourceFiles) {
  const match = path.basename(source).match(/^CLUBHOUSE 01\.(\d+)\.(?:png|jpe?g|webp)$/i);
  assert(match, `Unexpected source filename: ${source}`);
  const frame = Number(match[1]);
  assert(byFrame.has(frame), `${source}: no corresponding exported camera`);
  assert(!suppliedFrames.has(frame), `Ambiguous duplicate render for frame ${frame}`);
  suppliedFrames.add(frame);
  const folder = path.join(path.dirname(source), path.parse(source).name);
  const originalBytes = await readFile(path.join(input, source));
  sourceBytes += originalBytes.length;
  const original = await sharp(originalBytes, { limitInputPixels: false }).raw().toBuffer({ resolveWithObject: true });
  const raw = { width: original.info.width, height: original.info.height, channels: original.info.channels };
  const tileSize = raw.width / 16;
  assert.equal(raw.width / raw.height, 2, source);
  assert.equal(tileSize, raw.height / 8);
  assert(Number.isInteger(tileSize));
  const meta = JSON.parse((await record(path.join(folder, "meta.json"))).toString("utf8"));
  assert.deepEqual(meta, {
    width: raw.width, height: raw.height, cols: 16, rows: 8,
    tileWidth: tileSize, tileHeight: tileSize, preview: "preview.jpg",
    tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
  });
  const tileFolder = path.join(folder, "tiles");
  assert.equal((await readdir(path.join(output, tileFolder))).length, 128, `${folder}: exactly 128 complete tiles`);
  const jobs = [];
  for (let row = 0; row < 8; row++) for (let col = 0; col < 16; col++) jobs.push({ row, col });
  for (let index = 0; index < jobs.length; index += 4) {
    await Promise.all(jobs.slice(index, index + 4).map(async ({ row, col }) => {
      const tile = path.join(tileFolder, `tile_${col}_${row}.jpg`);
      const bytes = await record(tile);
      const image = await sharp(bytes).metadata();
      assert.equal(image.format, "jpeg", tile);
      assert.equal(image.chromaSubsampling, "4:4:4", tile);
      const decoded = await sharp(bytes, { failOn: "warning" }).raw().toBuffer({ resolveWithObject: true });
      assert.equal(decoded.info.width, tileSize, tile);
      assert.equal(decoded.info.height, tileSize, tile);
      decodedImages++;
      if (col === 0 && row === 0 || col === 8 && row === 4 || col === 15 && row === 7) {
        const expected = await sharp(original.data, { raw }).extract({
          left: col * tileSize, top: row * tileSize, width: tileSize, height: tileSize,
        }).jpeg({ quality: 95, chromaSubsampling: "4:4:4", mozjpeg: false }).toBuffer();
        assert.equal(hash(bytes), hash(expected), `${tile}: source crop and encoding are unchanged`);
        exactCropComparisons++;
      }
    }));
  }
  const previewBytes = await record(path.join(folder, "preview.jpg"));
  const preview = await sharp(previewBytes, { failOn: "warning" }).raw().toBuffer({ resolveWithObject: true });
  assert.equal(preview.info.width, 2000);
  assert.equal(preview.info.height, 1000);
  decodedImages++;
  mapping.push({ frame, nodeId: byFrame.get(frame).id, source: slash(source), sourceSha256: hash(originalBytes), folder: slash(folder) });
  console.log(`Verified frame ${frame}: 128 tiles + preview, original ${raw.width}x${raw.height}`);
}

const actualFiles = (await listFiles(output)).map(slash).sort();
assert.deepEqual(manifest.map(file => file.path).sort(), actualFiles, "No extra or unfinished upload files");
assert.equal(actualFiles.length, sourceFiles.length * 130);
assert.equal(decodedImages, sourceFiles.length * 129);
manifest.sort((a, b) => a.path.localeCompare(b.path));
const report = {
  sourceDirectory: "CLUBHOUSE NEW LOBBY PANO", outputDirectory: "public/clubhouse-panos-v2",
  cameraFile, cameraSha256: hash(cameraBytes), cameraNodes: nodes.length,
  availableFrames: [...suppliedFrames].sort((a, b) => a - b),
  missingRenderFrames: nodes.map(node => node.frame).filter(frame => !suppliedFrames.has(frame)),
  panoramas: sourceFiles.length, tiles: sourceFiles.length * 128, previews: sourceFiles.length,
  metadata: sourceFiles.length, files: actualFiles.length, sourceBytes,
  outputBytes: manifest.reduce((total, file) => total + file.bytes, 0), decodedImages, exactCropComparisons,
  grid: [16, 8], tileQuality: 95, tileChroma: "4:4:4", mapping,
};
const reportFolder = path.join(root, "output/clubhouse-v2");
await mkdir(reportFolder, { recursive: true });
await writeFile(path.join(reportFolder, "verification.json"), JSON.stringify(report, null, 2) + "\n");
await writeFile(path.join(reportFolder, "upload-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify({ ...report, mapping: undefined }, null, 2));
