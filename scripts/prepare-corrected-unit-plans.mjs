import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceFolder = "Whispers of Trees - Corrected Transparent Unit Plans";
const sourceRoot = path.join(project, "public", sourceFolder);
const outputRoot = path.join(project, "public/unit-plans");
const revision = "v3-corrected";
// The user approved the smaller preview's quality. Use one 2048px image for
// cards and enlargement, keeping the original descriptive filenames intact.
const encoding = { format: "avif", quality: 80, effort: 5, chromaSubsampling: "4:4:4", maxDimension: 2048, withoutEnlargement: true };
const args = process.argv.slice(2);
assert(args.every(arg => ["--audit", "--sample", "--verify", "--publish", "--benchmark"].includes(arg)), "Usage: node scripts/prepare-corrected-unit-plans.mjs [--audit|--sample|--verify|--benchmark] [--publish]");
assert(args.filter(arg => ["--audit", "--sample", "--verify", "--benchmark"].includes(arg)).length <= 1, "Choose a single mode.");
assert(!(args.includes("--publish") && (args.includes("--sample") || args.includes("--audit") || args.includes("--benchmark"))), "Publish only a fully verified set.");
const readJson = async filename => JSON.parse((await fs.readFile(filename, "utf8")).replace(/^\uFEFF/, ""));
const json = value => JSON.stringify(value, null, 2) + "\n";
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const exists = async filename => fs.access(filename).then(() => true, () => false);
// Two bounded jobs, each using two libvips threads, to limit RAM/CPU usage.
sharp.concurrency(2);
sharp.cache(false);
const ranges = new Map([
  ["First + Odd Floors", "First+Odd"], ["Ground + Even Floors", "Ground+Even"],
  ["First Floor", "First"], ["Ground Floor", "Ground"],
  ["Second + Even Floors", "Second+Even"], ["Third + Odd Floors", "Third+Odd"],
]);

async function audit() {
  const mapping = await readJson(path.join(project, "data/floor_plan_mapping.json"));
  const names = (await fs.readdir(sourceRoot)).filter(name => /\.png$/i.test(name)).sort();
  assert.equal(names.length, 48, "Expected exactly 48 corrected PNG plans.");
  const coverage = new Set(), plans = [];
  for (const name of names) {
    const match = name.match(/^Tower ([A-D]) - Flats? (\d{2}(?: & \d{2})?) - (\d+(?:\.\d+)?BHK \dT Type \d+[a-z]?) - (.+?) - (East|West|North|South)( - Special)?\.png$/);
    assert(match, `Unrecognized corrected plan name: ${name}`);
    const [, tower, flatToken, configuration, floorLabel, facing] = match;
    const floorRange = ranges.get(floorLabel);
    assert(floorRange, `Unknown floor variant: ${name}`);
    const flats = flatToken.split(" & ");
    for (const flat of flats) {
      const identity = `${tower}:${flat}:${floorRange}`;
      assert(!coverage.has(identity), `Duplicate corrected variant: ${identity}`);
      coverage.add(identity);
      const schedule = mapping.unit_mappings.find(record => record.tower === tower && record.flat === flat && record.floor_range === floorRange);
      assert(schedule, `No schedule mapping for ${identity}`);
      assert.equal(schedule.type.toUpperCase(), configuration.toUpperCase(), `BHK/type mismatch: ${identity}`);
      assert.equal(schedule.facing.toUpperCase(), facing.toUpperCase(), `Facing mismatch: ${identity}`);
    }
    const filename = path.join(sourceRoot, name);
    const sourceBytes = await fs.readFile(filename);
    const metadata = await sharp(sourceBytes).metadata();
    assert(metadata.hasAlpha && metadata.width && metadata.height, `Expected a transparent PNG: ${name}`);
    assert(!metadata.orientation || metadata.orientation === 1, `Unexpected orientation: ${name}`);
    const sourceSha256 = hash(sourceBytes);
    const key = `${revision}/${path.parse(name).name}.avif`;
    plans.push({ tower, flats, floorRange, configuration, facing, source: `${sourceFolder}/${name}`,
      key, r2Key: `TULA/Images/unit-plans/${key}`,
      sourceWidth: metadata.width, sourceHeight: metadata.height,
      sourceBytes: sourceBytes.length, sourceSha256, hasAlpha: true });
  }
  assert.equal(coverage.size, mapping.unit_mappings.length, "Not all schedule variants have a corrected source.");
  for (const record of mapping.unit_mappings) assert(coverage.has(`${record.tower}:${record.flat}:${record.floor_range}`));
  return plans;
}

async function verifyAsset(asset) {
  const filename = path.join(outputRoot, asset.key);
  const bytes = await fs.readFile(filename);
  const metadata = await sharp(bytes).metadata();
  assert.equal(metadata.compression, "av1", `Not AVIF: ${asset.key}`);
  assert.equal(Math.max(metadata.width, metadata.height), encoding.maxDimension);
  assert(Math.abs(metadata.width - asset.sourceWidth * metadata.height / asset.sourceHeight) <= 1, `Aspect ratio changed: ${asset.key}`);
  assert(metadata.hasAlpha, `Lost transparency: ${asset.key}`);
  // Decode as well as reading headers, to reject truncated/corrupt encoded images.
  const alpha = await sharp(bytes).extractChannel("alpha").stats();
  assert.equal(alpha.channels[0].min, 0, `Missing transparent pixels: ${asset.key}`);
  assert.equal(alpha.channels[0].max, 255, `Missing opaque pixels: ${asset.key}`);
  assert(bytes.length < asset.sourceBytes / 4, `Unexpectedly large AVIF: ${asset.key}`);
  assert.equal(hash(await fs.readFile(path.join(project, "public", asset.source))), asset.sourceSha256, "Original source changed.");
  return { ...asset, width: metadata.width, height: metadata.height, avifBytes: bytes.length, avifSha256: hash(bytes) };
}

const plans = await audit();
console.log(`AUDIT PASS: ${plans.length} transparent corrected sources cover all 50 tower/flat/floor variants. Original filenames; max ${encoding.maxDimension}px; AVIF q${encoding.quality}, 4:4:4.`);
if (args.includes("--audit")) process.exit(0);
if (args.includes("--benchmark")) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "tula-plan-avif-qa-"));
  const sample = plans.find(asset => asset.tower === "B" && asset.flats[0] === "01" && asset.floorRange === "Third+Odd");
  const input = await sharp(path.join(project, "public", sample.source)).extract({ left: 1000, top: 300, width: 1024, height: 1024 }).png().toBuffer();
  await fs.writeFile(path.join(directory, "original.png"), input);
  for (const effort of [4, 5, 6, 7]) {
    const started = Date.now();
    const bytes = await sharp(input).avif({ quality: encoding.quality, effort, chromaSubsampling: "4:4:4" }).toBuffer();
    await fs.writeFile(path.join(directory, `effort-${effort}.png`), await sharp(bytes).png().toBuffer());
    console.log(JSON.stringify({ effort, quality: encoding.quality, bytes: bytes.length, seconds: (Date.now() - started) / 1000 }));
  }
  console.log(`Visual quality comparison: ${directory}`);
  process.exit(0);
}
const selected = args.includes("--sample") ? plans.filter(asset =>
  asset.tower === "A" && asset.flats.includes("02") && asset.floorRange === "First+Odd" ||
  asset.tower === "B" && asset.flats.includes("01") && asset.floorRange === "Third+Odd" ||
  asset.tower === "D" && asset.flats.includes("04") && asset.floorRange === "First+Odd"
) : plans;
const assets = new Array(selected.length);
let cursor = 0;
async function processAsset(asset, index) {
  const started = Date.now();
  const destination = path.join(outputRoot, asset.key);
  if (!args.includes("--verify") && !await exists(destination)) {
    const bytes = await fs.readFile(path.join(project, "public", asset.source));
    const encoded = await sharp(bytes)
      .resize({ width: encoding.maxDimension, height: encoding.maxDimension, fit: "inside", withoutEnlargement: true })
      .avif({ quality: encoding.quality, effort: encoding.effort, chromaSubsampling: encoding.chromaSubsampling }).toBuffer();
    await fs.mkdir(path.dirname(destination), { recursive: true });
    // Add the new descriptive-name AVIFs only. Never replace an original PNG.
    await fs.writeFile(destination, encoded, { flag: "wx" });
  }
  const checked = await verifyAsset(asset);
  assets[index] = checked;
  console.log(`[${index + 1}/${selected.length}] ${asset.tower}-${asset.flats.join("&")} ${asset.floorRange}: ${checked.width}x${checked.height}, ${(checked.avifBytes / 1024).toFixed(0)} KiB; ${((Date.now() - started) / 1000).toFixed(1)}s`);
}
await Promise.all(Array.from({ length: 2 }, async () => {
  while (cursor < selected.length) {
    const index = cursor++;
    await processAsset(selected[index], index);
  }
}));
// Regeneration must not silently switch the app back to local images after upload.
const assetBaseUrl = (await readJson(path.join(project, "data/unit-plan-assets.json"))).assetBaseUrl
  || "https://cdn.sthyra.com/TULA/Images/unit-plans";
const manifest = { version: 3, assetBaseUrl, sourceCollection: sourceFolder,
  encoding, assets, sharedVariants: [], retainedLegacyVariants: [] };
if (!args.includes("--sample")) {
  const candidate = path.join(outputRoot, revision, "manifest.json");
  if (!args.includes("--verify")) await fs.writeFile(candidate, json(manifest));
  else assert.deepEqual(await readJson(candidate), manifest);
  if (args.includes("--publish")) {
    await fs.writeFile(path.join(project, "data/unit-plan-assets.json"), json(manifest));
    console.log("Published the complete corrected manifest. Both detail and comparison views use the shared resolver.");
  }
}
const sourceBytes = assets.reduce((sum, asset) => sum + asset.sourceBytes, 0);
const avifBytes = assets.reduce((sum, asset) => sum + asset.avifBytes, 0);
console.log(JSON.stringify({ plans: assets.length, sourceMiB: +(sourceBytes / 1048576).toFixed(2), avifMiB: +(avifBytes / 1048576).toFixed(2),
  reductionPercent: +((1 - avifBytes / sourceBytes) * 100).toFixed(2), manifestPublished: args.includes("--publish"), uploaded: false, deleted: false }, null, 2));
