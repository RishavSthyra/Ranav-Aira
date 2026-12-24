import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

sharp.concurrency(2);
const completedOnly = process.argv.includes("--completed");
const manifest = completedOnly
  ? { sourceDirectory: "public/Aira - 8K PNG", assets: await Promise.all(
    (await readdir("output/aira-floor-plans")).filter(name => name.endsWith(".asset.json"))
      .map(name => readFile(path.join("output/aira-floor-plans", name), "utf8").then(JSON.parse)),
  ) }
  : JSON.parse(await readFile("data/aira-floor-plan-assets.json", "utf8"));
if (!completedOnly) assert.equal(manifest.assets.length, 9);
const results = [];
for (const asset of manifest.assets) {
  const original = await readFile(path.join(manifest.sourceDirectory, asset.source));
  assert.equal(createHash("sha256").update(original).digest("hex"), asset.sourceSha256, "Original PNG must remain unchanged");
  const png = path.join("output/aira-floor-plans", `${asset.slug}.transparent.png`);
  const { data: reference, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const source = await sharp(original).extract(asset.crop).removeAlpha().raw().toBuffer();
  let opaquePixels = 0, opaqueRgbChanges = 0, maxWhiteCompositeError = 0;
  for (let p = 0; p < info.width * info.height; p++) {
    const i = p * 4, j = p * 3, alpha = reference[i + 3];
    if (alpha === 255) {
      opaquePixels++;
      for (let c = 0; c < 3; c++) if (reference[i + c] !== source[j + c]) opaqueRgbChanges++;
    } else if (alpha > 0) {
      for (let c = 0; c < 3; c++) maxWhiteCompositeError = Math.max(maxWhiteCompositeError,
        Math.abs(Math.round(reference[i + c] * alpha / 255 + 255 - alpha) - source[j + c]));
    }
  }
  assert.equal(opaqueRgbChanges, 0, "Opaque plan/label pixels must be bit-identical before AVIF encoding");
  assert(maxWhiteCompositeError <= 1, "Exterior shadow unmatting must reproduce the source on white");
  const masterFile = path.join("public", asset.image);
  const { data: decoded, info: decodedInfo } = await sharp(masterFile).raw().toBuffer({ resolveWithObject: true });
  assert.equal(decodedInfo.width, info.width); assert.equal(decodedInfo.height, info.height); assert.equal(decodedInfo.channels, 4);
  let squaredError = 0, alphaSquaredError = 0, maxAlphaError = 0;
  for (let p = 0; p < info.width * info.height; p++) {
    const i = p * 4;
    maxAlphaError = Math.max(maxAlphaError, Math.abs(reference[i + 3] - decoded[i + 3]));
    alphaSquaredError += (reference[i + 3] - decoded[i + 3]) ** 2;
    if (reference[i + 3] !== 255) continue;
    for (let c = 0; c < 3; c++) squaredError += (reference[i + c] - decoded[i + c]) ** 2;
  }
  const psnrDb = 10 * Math.log10(255 ** 2 / (squaredError / (opaquePixels * 3)));
  const alphaPsnrDb = 10 * Math.log10(255 ** 2 / (alphaSquaredError / (info.width * info.height)));
  assert(psnrDb >= 40, `Native master quality below target: ${asset.slug} ${psnrDb}`);
  // AVIF is deliberately near-lossless, not bit-exact. Check the whole matte's
  // fidelity, not a single quantized sample at a soft exterior shadow edge.
  assert(alphaPsnrDb >= 50, `Alpha fidelity below target: ${asset.slug} ${alphaPsnrDb}`);
  const preview = await sharp(path.join("public", asset.previewImage)).metadata();
  assert(preview.hasAlpha); assert(Math.max(preview.width, preview.height) <= 2048);
  results.push({ slug: asset.slug, width: info.width, height: info.height, opaquePixels, opaqueRgbChanges, maxWhiteCompositeError,
    nativeMasterPsnrDb: psnrDb, alphaPsnrDb, maxAlphaError, avifBytes: asset.avifBytes, previewBytes: asset.previewBytes });
  console.log(JSON.stringify(results.at(-1)));
}
await writeFile(`output/aira-floor-plans/verification${completedOnly ? ".partial" : ""}.json`, `${JSON.stringify(results, null, 2)}\n`);
console.log(`${results.length} source hashes, plan pixels, alpha masks and AVIF quality checks passed.`);
