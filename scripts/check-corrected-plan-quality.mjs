import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await fs.readFile(path.join(project, "data/unit-plan-assets.json"), "utf8"));
assert.equal(manifest.version, 3, "Publish the complete corrected manifest first.");
const directory = await fs.mkdtemp(path.join(os.tmpdir(), "tula-corrected-plan-quality-"));
sharp.concurrency(2);
sharp.cache(false);
const checks = [
  { tower: "A", flat: "02", floorRange: "First+Odd", left: 100, top: 100 },
  { tower: "B", flat: "01", floorRange: "Third+Odd", left: 1000, top: 300 },
  { tower: "D", flat: "04", floorRange: "First+Odd", left: 3000, top: 1000 },
];
for (const check of checks) {
  const asset = manifest.assets.find(item => item.tower === check.tower && item.flats.includes(check.flat) && item.floorRange === check.floorRange);
  assert(asset);
  const region = { left: Math.floor(asset.width * 0.2), top: Math.floor(asset.height * 0.15), width: 512, height: 512 };
  const resized = await sharp(path.join(project, "public", asset.source))
    .resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).png().toBuffer();
  const original = await sharp(resized).extract(region).flatten({ background: "white" }).removeAlpha().raw().toBuffer();
  const encoded = await sharp(path.join(project, "public/unit-plans", asset.key)).extract(region).flatten({ background: "white" }).removeAlpha().raw().toBuffer();
  assert.equal(original.length, encoded.length);
  let squaredError = 0;
  for (let index = 0; index < original.length; index++) squaredError += (original[index] - encoded[index]) ** 2;
  const mse = squaredError / original.length;
  const psnr = mse === 0 ? Infinity : 10 * Math.log10(255 ** 2 / mse);
  assert(psnr >= 35, `Unexpectedly high loss in ${check.tower}-${check.flat}: ${psnr.toFixed(2)} dB`);
  const filename = `${check.tower}-${check.flat}-${check.floorRange.replace("+", "-")}`;
  for (const [label, bytes] of [["original", original], ["avif", encoded]]) {
    await sharp(bytes, { raw: { width: 512, height: 512, channels: 3 } }).png().toFile(path.join(directory, `${filename}-${label}.png`));
  }
  console.log(`${filename}: 2048px crop PSNR ${psnr.toFixed(2)} dB`);
}
console.log(`Visual comparison crops: ${directory}`);
