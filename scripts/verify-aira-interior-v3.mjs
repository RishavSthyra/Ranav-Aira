import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDirectory = "public/aira-interior-panos-v3";
const reportDirectory = path.join(root, "output/aira-interior-v3");
const groups = [
  { unit: "1", source: "AIRA INTERIOR UNIT 1 PANOS", prefix: "AIRA UNIT 1 INTERIOR PANOS.", count: 15 },
  { unit: "2", source: "AIRA INTERIOR UNIT 2  PANOS", prefix: "AIRA INTERIOR UNIT 2  PANOS.", count: 16 },
  { unit: "3", source: "AIRA INTERIOR UNIT 3  PANOS", prefix: "AIRA INTERIOR UNIT 3 PANOS.", count: 15 },
];
const expectedMeta = {
  width: 8640, height: 4320, cols: 16, rows: 8, tileWidth: 540,
  tileHeight: 540, preview: "preview.jpg", tileFormat: "jpg",
  tileUrl: "tiles/tile_{col}_{row}.jpg",
};
const expectedTiles = Array.from({ length: 128 }, (_, index) =>
  `tile_${index % 16}_${Math.floor(index / 16)}.jpg`).sort();
const manifest = [];
const sourceManifest = [];
const summary = [];
let sourceBytes = 0, outputBytes = 0, decodedImages = 0, comparedSourceTiles = 0;
sharp.concurrency(1);

async function fileHash(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

async function recordOutput(relative, bytes) {
  const file = path.join(root, outputDirectory, relative);
  const stat = await fs.stat(file);
  assert(stat.size > 0, `Empty output: ${relative}`);
  const sha256 = bytes
    ? createHash("sha256").update(bytes).digest("hex")
    : await fileHash(file);
  outputBytes += stat.size;
  manifest.push({ path: relative.replaceAll("\\", "/"), bytes: stat.size, sha256 });
}

assert.deepEqual((await fs.readdir(path.join(root, outputDirectory))).sort(), ["1", "2", "3"]);
for (const group of groups) {
  const sourceDirectory = path.join(root, group.source);
  const files = (await fs.readdir(sourceDirectory)).filter(file => /\.(png|jpe?g|webp)$/i.test(file)).sort();
  const expectedSources = Array.from({ length: group.count }, (_, index) =>
    `${group.prefix}${String(index).padStart(5, "0")}.png`);
  assert.deepEqual(files, expectedSources, `Missing, extra or renamed source in unit ${group.unit}`);
  const unitOutput = path.join(root, outputDirectory, group.unit);
  assert.deepEqual((await fs.readdir(unitOutput)).sort(), files.map(file => path.parse(file).name).sort());
  const groupByteStart = outputBytes;

  for (const [index, file] of files.entries()) {
    const source = path.join(sourceDirectory, file);
    const sourceMeta = await sharp(source, { limitInputPixels: false }).metadata();
    assert.equal(sourceMeta.width, expectedMeta.width, source);
    assert.equal(sourceMeta.height, expectedMeta.height, source);
    const stat = await fs.stat(source);
    sourceBytes += stat.size;
    sourceManifest.push({ unit: group.unit, path: `${group.source}/${file}`, bytes: stat.size, sha256: await fileHash(source) });
    const relative = path.join(group.unit, path.parse(file).name);
    const folder = path.join(root, outputDirectory, relative);
    assert.deepEqual((await fs.readdir(folder)).sort(), ["meta.json", "preview.jpg", "tiles"]);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(folder, "meta.json"), "utf8")), expectedMeta);
    await recordOutput(path.join(relative, "meta.json"));
    assert.deepEqual((await fs.readdir(path.join(folder, "tiles"))).sort(), expectedTiles,
      `Missing, extra or partial tiles in ${relative}`);

    const images = [{ name: "preview.jpg", width: 2000, height: 1000, tile: false },
      ...expectedTiles.map(name => ({ name: path.join("tiles", name), width: 540, height: 540, tile: true }))];
    for (let start = 0; start < images.length; start += 8) {
      await Promise.all(images.slice(start, start + 8).map(async image => {
        const imagePath = path.join(folder, image.name);
        const buffer = await fs.readFile(imagePath);
        const decoder = sharp(buffer, { failOn: "warning" });
        const meta = await decoder.metadata();
        assert.equal(meta.format, "jpeg", imagePath);
        assert.equal(meta.width, image.width, imagePath);
        assert.equal(meta.height, image.height, imagePath);
        if (image.tile) assert.equal(meta.chromaSubsampling, "4:4:4", imagePath);
        await decoder.raw().toBuffer();
        decodedImages++;
        await recordOutput(path.join(relative, image.name), buffer);
      }));
    }

    // Compare the first/last source of each unit with its exact encoded crops.
    // This catches transposed indexes, gaps, rescaling and unintended settings.
    if (index === 0 || index === files.length - 1) {
      const { data, info } = await sharp(source, { limitInputPixels: false, sequentialRead: true })
        .raw().toBuffer({ resolveWithObject: true });
      const raw = { width: info.width, height: info.height, channels: info.channels };
      for (const [col, row] of [[0, 0], [8, 4], [15, 7]]) {
        const expected = await sharp(data, { raw })
          .extract({ left: col * 540, top: row * 540, width: 540, height: 540 })
          .jpeg({ quality: 95, chromaSubsampling: "4:4:4", mozjpeg: false }).toBuffer();
        assert(expected.equals(await fs.readFile(path.join(folder, "tiles", `tile_${col}_${row}.jpg`))),
          `Tile crop/encoding differs from the source: ${relative}, ${col}/${row}`);
        comparedSourceTiles++;
      }
    }
    console.log(`Verified unit ${group.unit}: ${index + 1}/${files.length} panoramas`);
  }
  summary.push({ unit: group.unit, sourceDirectory: group.source, panoramas: files.length,
    tiles: files.length * 128, files: files.length * 130, outputBytes: outputBytes - groupByteStart });
}

manifest.sort((a, b) => a.path.localeCompare(b.path));
const panoramas = groups.reduce((sum, group) => sum + group.count, 0);
assert.equal(decodedImages, panoramas * 129);
assert.equal(manifest.length, panoramas * 130);
const report = {
  outputDirectory, groups: summary, panoramas, tiles: panoramas * 128,
  previews: panoramas, metadata: panoramas, files: manifest.length, sourceBytes, outputBytes,
  resolution: [8640, 4320], grid: [16, 8], tileSize: 540, tileQuality: 95,
  tileChroma: "4:4:4", previewResolution: [2000, 1000], previewQuality: 90,
  allOutputImagesDecoded: true, decodedImages, comparedSourceTiles,
  sourceNamesAndUnitSeparationPreserved: true, runtimeMappingChanged: false,
};
await fs.mkdir(reportDirectory, { recursive: true });
await fs.writeFile(path.join(reportDirectory, "verification.json"), JSON.stringify(report, null, 2) + "\n");
await fs.writeFile(path.join(reportDirectory, "source-manifest.json"), JSON.stringify(sourceManifest, null, 2) + "\n");
await fs.writeFile(path.join(reportDirectory, "upload-manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
