import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { removeOuterWhiteBackground } from "./lib/outer-white-background.mjs";

sharp.concurrency(4);
sharp.cache({ memory: 128, files: 0, items: 16 });
const root = process.cwd();
const sources = JSON.parse(await readFile(path.join(root, "data/aira-floor-plan-sources.json"), "utf8"));
const sourceRoot = path.join(root, sources.sourceDirectory);
const workRoot = path.join(root, "output/aira-floor-plans");
const publicRoot = path.join(root, "public/unit-plans/aira/v1");
const previewOnly = process.argv.includes("--preview-only");
const sampleOnly = process.argv.includes("--sample");
const benchmark = process.argv.includes("--benchmark");
const onlySlug = process.argv.find(arg => arg.startsWith("--only="))?.slice(7);
const jobs = Math.min(3, Math.max(1, Number(process.argv.find(arg => arg.startsWith("--jobs="))?.slice(7)) || 1));
const quality = 82;
const effort = 8;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const rawOptions = (width, height, channels = 4) => ({ raw: { width, height, channels } });
const avifOptions = { quality, effort, chromaSubsampling: "4:4:4", bitdepth: 8 };
await mkdir(workRoot, { recursive: true });
await mkdir(publicRoot, { recursive: true });
await mkdir(path.join(publicRoot, "preview"), { recursive: true });

const supplied = (await readdir(sourceRoot)).filter(name => /\.png$/i.test(name)).sort();
if (JSON.stringify(supplied) !== JSON.stringify(sources.plans.map(plan => plan.source).sort())) throw new Error("PNG sources and explicit plan mapping differ.");
if (jobs > 1 && !onlySlug && !previewOnly && !benchmark && !sampleOnly) {
  let next = 0;
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (next < sources.plans.length) {
      const plan = sources.plans[next++];
      await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [process.argv[1], `--only=${plan.slug}`], { stdio: "inherit", shell: false });
        child.on("error", reject);
        child.on("exit", code => code === 0 ? resolve() : reject(new Error(`${plan.slug} exited ${code}`)));
      });
    }
  }));
  const completed = await Promise.all(sources.plans.map(plan => readFile(path.join(workRoot, `${plan.slug}.asset.json`), "utf8").then(JSON.parse)));
  await publishManifest(completed);
  process.exit(0);
}
const assets = [];
const selectedPlans = onlySlug ? sources.plans.filter(plan => plan.slug === onlySlug) : sampleOnly ? sources.plans.slice(0, 1) : sources.plans;
if (!selectedPlans.length) throw new Error("Unknown plan selection");
for (const plan of selectedPlans) {
  const started = Date.now();
  const sourceFile = path.join(sourceRoot, plan.source);
  const sourceBytes = await readFile(sourceFile);
  const sourceSha256 = hash(sourceBytes);
  if (!previewOnly && !benchmark) {
    try {
      const cached = JSON.parse(await readFile(path.join(workRoot, `${plan.slug}.asset.json`), "utf8"));
      const previousEncoding = cached.encoding ?? { quality: 82, effort: 8, chromaSubsampling: "4:4:4", bitdepth: 8 };
      const full = await readFile(path.join(root, "public", cached.image));
      const preview = await stat(path.join(root, "public", cached.previewImage));
      if (cached.sourceSha256 === sourceSha256 && cached.maskVersion === 2 &&
          JSON.stringify(previousEncoding) === JSON.stringify(avifOptions) &&
          cached.avifSha256 === hash(full) && preview.size === cached.previewBytes) {
        assets.push(cached);
        console.log(`${plan.slug}: verified existing export; skipping recompression.`);
        continue;
      }
    } catch { /* Missing, partial or outdated output: regenerate this plan only. */ }
  }
  const transparentFile = path.join(workRoot, `${plan.slug}.transparent.png`);
  const sidecar = path.join(workRoot, `${plan.slug}.mask.json`);
  let maskInfo;
  try {
    maskInfo = JSON.parse(await readFile(sidecar, "utf8"));
    if (maskInfo.sourceSha256 !== sourceSha256 || maskInfo.maskVersion !== 2) maskInfo = null;
    await stat(transparentFile);
  } catch { maskInfo = null; }
  if (!maskInfo) {
    const { data: rgb, info } = await sharp(sourceBytes).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const result = removeOuterWhiteBackground(rgb, info.width, info.height);
    // Crop transparent margins only, with 24 original pixels of breathing room.
    // No resize, rotation, sharpening or generated/reconstructed plan pixels.
    const left = Math.max(0, result.bounds.left - 24);
    const top = Math.max(0, result.bounds.top - 24);
    const crop = { left, top,
      width: Math.min(info.width, result.bounds.left + result.bounds.width + 24) - left,
      height: Math.min(info.height, result.bounds.top + result.bounds.height + 24) - top };
    await sharp(result.rgba, rawOptions(info.width, info.height)).extract(crop).png({ compressionLevel: 9 }).toFile(transparentFile);
    maskInfo = { maskVersion: 2, sourceSha256, sourceWidth: info.width, sourceHeight: info.height, crop, removedPixels: result.removedPixels, shadowPixels: result.shadowPixels, threshold: 254 };
    await writeFile(sidecar, `${JSON.stringify(maskInfo, null, 2)}\n`);
    console.log(`${plan.slug}: outer white removed; ${crop.width} x ${crop.height} native pixels retained.`);
  }
  const previewFile = path.join(workRoot, `${plan.slug}.review.png`);
  await sharp(transparentFile).resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).flatten({ background: "#9eaa9b" }).png().toFile(previewFile);
  if (previewOnly) continue;
  if (benchmark) {
    const meta = await sharp(transparentFile).metadata();
    const patch = await sharp(transparentFile).extract({ left: Math.floor(meta.width * .55), top: Math.floor(meta.height * .4), width: 1024, height: 1024 }).png().toBuffer();
    const { data: reference } = await sharp(patch).raw().toBuffer({ resolveWithObject: true });
    const report = [];
    for (const q of [75, 82, 90]) {
      const encoded = await sharp(patch).avif({ ...avifOptions, quality: q }).toBuffer();
      const decoded = await sharp(encoded).raw().toBuffer();
      let squared = 0;
      for (let i = 0; i < reference.length; i++) squared += (reference[i] - decoded[i]) ** 2;
      const mse = squared / reference.length;
      report.push({ quality: q, bytes: encoded.length, psnrDb: 10 * Math.log10(255 ** 2 / mse) });
      await writeFile(path.join(workRoot, `benchmark-q${q}.avif`), encoded);
    }
    await writeFile(path.join(workRoot, "compression-benchmark.json"), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report));
    continue;
  }
  const key = `/unit-plans/aira/v1/${plan.slug}.avif`;
  const previewKey = `/unit-plans/aira/v1/preview/${plan.slug}.avif`;
  console.log(`${plan.slug}: encoding native master (quality ${quality}, effort ${effort}, 4:4:4)…`);
  const fullFile = path.join(root, "public", key);
  const smallFile = path.join(root, "public", previewKey);
  await sharp(transparentFile).avif(avifOptions).toFile(fullFile);
  await sharp(transparentFile).resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).avif({ ...avifOptions, quality: 80, effort: 7 }).toFile(smallFile);
  const full = await sharp(fullFile).metadata();
  const preview = await sharp(smallFile).metadata();
  const fullStats = await sharp(fullFile).stats();
  if (!full.hasAlpha || fullStats.isOpaque || full.width !== maskInfo.crop.width || full.height !== maskInfo.crop.height) throw new Error(`Invalid alpha or dimensions: ${key}`);
  const asset = { ...plan, sourceSha256, sourceBytes: sourceBytes.length, ...maskInfo, encoding: avifOptions, image: key, previewImage: previewKey,
    width: full.width, height: full.height, previewWidth: preview.width, previewHeight: preview.height,
    avifBytes: (await stat(fullFile)).size, previewBytes: (await stat(smallFile)).size, avifSha256: hash(await readFile(fullFile)) };
  assets.push(asset);
  await writeFile(path.join(workRoot, `${plan.slug}.asset.json`), `${JSON.stringify(asset, null, 2)}\n`);
  console.log(`${plan.slug}: ${((await stat(fullFile)).size / 1024).toFixed(1)} KB master; ${((await stat(smallFile)).size / 1024).toFixed(1)} KB preview; ${((Date.now() - started) / 1000).toFixed(1)}s.`);
}
if (!previewOnly && !benchmark && !sampleOnly && !onlySlug) await publishManifest(assets);

async function publishManifest(assets) {
  const manifest = { version: 1, sourceDirectory: sources.sourceDirectory, mappingBasis: sources.mappingBasis,
    processing: { background: "border-connected neutral paper >= 160; whites >= 254 removed, grey shadows unmatted from white; opaque architectural pixels untouched", originalPngsModified: false,
      crop: "transparent margins only, 24 native pixels padding; no master resizing", encoding: { format: "avif", ...avifOptions, lossless: false },
      preview: { maxDimension: 2048, quality: 80, effort: 7, chromaSubsampling: "4:4:4" } }, assets };
  await writeFile(path.join(root, "data/aira-floor-plan-assets.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  const totals = assets.reduce((sum, item) => ({ source: sum.source + item.sourceBytes, master: sum.master + item.avifBytes, preview: sum.preview + item.previewBytes }), { source: 0, master: 0, preview: 0 });
  console.log(JSON.stringify({ plans: assets.length, totals, mastersReductionPercent: 100 * (1 - totals.master / totals.source) }));
}
