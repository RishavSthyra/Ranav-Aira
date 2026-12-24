import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

// The NAS is a read-only metadata source. All generated files stay under public.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicRoot = fs.realpathSync(path.join(project, "public"));
const version = process.env.PANO_PACKAGE_VERSION || "v1";
if (!["v1", "v2"].includes(version)) throw new Error("PANO_PACKAGE_VERSION must be v1 or v2.");
const inputRoot = fs.realpathSync(process.env.PANO_INPUT_ROOT || path.join(publicRoot, "Upscaled_Panos_Bareshells"));
const coordinatesRoot = fs.realpathSync(process.env.PANO_COORDINATES_ROOT || "Y:/Rishav/Tula/Bareshell Panos/TULA_48_Unique_Plans_4K_Panoramas_With_Max_Coordinates");
const outputRoot = path.resolve(publicRoot, `interior-bareshell-48-plans-${version}`);
const args = process.argv.slice(2);
const auditOnly = args.includes("--audit");
const verifyOnly = args.includes("--verify");
const planArg = args.indexOf("--plan");
const selectedPlan = planArg < 0 ? null : args[planArg + 1];
if (args.some((arg, index) => !["--audit", "--verify", "--plan"].includes(arg) && !(planArg >= 0 && index === planArg + 1))) throw new Error("Usage: node scripts/prepare-bareshell-plan-panos.mjs [--audit|--verify] [--plan P02]");
if (planArg >= 0 && !/^P\d{2}$/.test(selectedPlan || "")) throw new Error("Use --plan P01 through P48.");
if (auditOnly && verifyOnly) throw new Error("Choose audit or verify, not both.");
const OWNER = `tula-bareshell-plan-tiles-${version}`;
const COLS = 16, ROWS = 8, WIDTH = version === "v2" ? 8192 : 12288, HEIGHT = WIDTH / 2;
const PLAN_CONCURRENCY = Number(process.env.PANO_PLAN_CONCURRENCY || "2");
if (!Number.isInteger(PLAN_CONCURRENCY) || PLAN_CONCURRENCY < 1 || PLAN_CONCURRENCY > 2) throw new Error("PANO_PLAN_CONCURRENCY must be 1 or 2 to keep decoded-image memory bounded.");
const TILE_CONCURRENCY = Math.max(1, Math.min(16, Math.floor(os.availableParallelism() / PLAN_CONCURRENCY)));
const imagePattern = /\.(?:jpe?g|png|webp)$/i;
const hash = data => createHash("sha256").update(data).digest("hex");
const json = value => JSON.stringify(value, null, 2) + "\n";
const readJson = filename => JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
const relative = (...parts) => parts.join("/");

function assertLocalOutput(filename) {
  const resolved = path.resolve(filename);
  if (resolved !== outputRoot && !resolved.startsWith(outputRoot + path.sep)) throw new Error("Output escaped its dedicated folder: " + filename);
  // Do not follow a pre-existing junction or symlink into any source directory.
  let current = resolved;
  while (current !== publicRoot) {
    if (!current.startsWith(publicRoot + path.sep)) throw new Error("Output is not inside local public: " + filename);
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new Error("Refusing symlink/junction output: " + current);
    current = path.dirname(current);
  }
}
function ensureOutput(folder) {
  assertLocalOutput(folder);
  fs.mkdirSync(folder, { recursive: true });
}
function save(filename, value) {
  assertLocalOutput(filename);
  fs.writeFileSync(filename, json(value), "utf8");
}
function preserve(filename, bytes) {
  assertLocalOutput(filename);
  if (fs.existsSync(filename)) {
    if (!fs.readFileSync(filename).equals(Buffer.from(bytes))) throw new Error("Existing metadata differs; nothing overwritten: " + filename);
  } else fs.writeFileSync(filename, bytes, { flag: "wx" });
}

async function audit() {
  const folders = fs.readdirSync(inputRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  const nasFolders = fs.readdirSync(coordinatesRoot, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
  if (JSON.stringify(folders) !== JSON.stringify(nasFolders)) throw new Error("Local plan folders and NAS plan folders differ.");
  const plans = [];
  for (const folder of folders) {
    const match = folder.match(/^(P\d{2}) - (.+?) - ([A-D]-(?:G\d{2}|\d{3,4})) - (.+)$/);
    if (!match) throw new Error("Unexpected plan folder: " + folder);
    const [, id, configuration, representativeUnit, floorVariant] = match;
    const input = path.join(inputRoot, folder), source = path.join(coordinatesRoot, folder);
    const metadataFiles = fs.readdirSync(source).filter(name => /\.(?:json|csv)$/i.test(name)).sort();
    const coordinateFiles = metadataFiles.filter(name => /_panoramas\.json$/i.test(name));
    if (coordinateFiles.length !== 1) throw new Error("Expected exactly one panorama coordinate JSON in " + folder);
    const coordinateFile = coordinateFiles[0];
    const originals = metadataFiles.map(name => ({ name, bytes: fs.readFileSync(path.join(source, name)) }));
    const coordinateBytes = originals.find(file => file.name === coordinateFile).bytes;
    const nodes = JSON.parse(coordinateBytes.toString("utf8").replace(/^\uFEFF/, ""));
    if (!Array.isArray(nodes) || !nodes.length) throw new Error("Coordinate JSON is not a nonempty node array: " + folder);
    const images = fs.readdirSync(input).filter(name => imagePattern.test(name)).sort();
    const imageByStem = new Map();
    for (const image of images) {
      const stem = path.parse(image).name.toLowerCase();
      if (imageByStem.has(stem)) throw new Error("Duplicate source image stem in " + folder);
      imageByStem.set(stem, image);
    }
    const seenIds = new Set(), seenFolders = new Set(), seenImages = new Set();
    const entries = [];
    for (const node of nodes) {
      if (typeof node.id !== "string" || seenIds.has(node.id) || typeof node.image_filename !== "string") throw new Error("Missing/duplicate node identity in " + folder);
      for (const key of ["x", "y", "z", "yaw", "pitch", "roll", "frame"]) if (!Number.isFinite(node[key])) throw new Error("Invalid " + key + " for " + node.id);
      for (const key of ["forward_vector", "right_vector", "left_vector"]) for (const axis of ["x", "y", "z"]) if (!Number.isFinite(node[key]?.[axis])) throw new Error("Invalid " + key + " for " + node.id);
      const stem = path.parse(node.image_filename).name.toLowerCase();
      const sourceImage = imageByStem.get(stem);
      const frame = stem.match(/_f(\d+)$/i)?.[1];
      if (!sourceImage || !frame || seenImages.has(sourceImage)) throw new Error("Image/coordinate mismatch for " + node.id);
      const panoFolder = `PANO.${frame.padStart(5, "0")}`;
      if (seenFolders.has(panoFolder)) throw new Error("Duplicate output frame folder in " + folder);
      const info = await sharp(path.join(input, sourceImage), { limitInputPixels: false }).metadata();
      if (info.width !== WIDTH || info.height !== HEIGHT || info.orientation && info.orientation !== 1) throw new Error("Unexpected upscaled image dimensions/orientation: " + sourceImage);
      const stat = fs.statSync(path.join(input, sourceImage));
      entries.push({ node, sourceImage, sourceSize: stat.size, sourceMtimeMs: stat.mtimeMs, panoFolder });
      seenIds.add(node.id); seenFolders.add(panoFolder); seenImages.add(sourceImage);
    }
    if (seenImages.size !== images.length) throw new Error("Unmapped local panoramas in " + folder);
    const sourceFingerprint = hash(json({ files: originals.map(file => [file.name, hash(file.bytes)]), images: entries.map(entry => [entry.sourceImage, entry.sourceSize, entry.sourceMtimeMs]) }));
    plans.push({ id, folder, configuration, representativeUnit, floorVariant, input, coordinateFile, originals, coordinateSha256: hash(coordinateBytes), sourceFingerprint, entries });
    console.log(`[AUDIT] ${id}: ${entries.length} images matched to source JSON at ${WIDTH} x ${HEIGHT}`);
  }
  return plans;
}

function planManifest(plan, complete = false) {
  return {
    schemaVersion: 1, complete, planId: plan.id, folderName: plan.folder,
    configuration: plan.configuration, representativeUnit: plan.representativeUnit, floorVariant: plan.floorVariant,
    panoramaCount: plan.entries.length, coordinateFile: plan.coordinateFile,
    originalMetadataFiles: plan.originals.map(file => ({ name: file.name, sha256: hash(file.bytes) })),
    coordinateSha256: plan.coordinateSha256, sourceFingerprint: plan.sourceFingerprint,
    coordinates: "Original export values and units, unchanged. Angles are in degrees. No room labels have been inferred.",
    panos: plan.entries.map(entry => ({ ...entry.node, sourceImage: entry.sourceImage, panoFolder: entry.panoFolder,
      meta: relative(entry.panoFolder, "meta.json"), preview: relative(entry.panoFolder, "preview.jpg"),
      coordinates: relative(entry.panoFolder, "coordinates.json"), tileUrl: relative(entry.panoFolder, "tiles/tile_{col}_{row}.jpg") })),
  };
}

function writeIndex(plans) {
  const records = plans.map(plan => {
    const filename = path.join(outputRoot, plan.folder, "plan.json");
    const complete = fs.existsSync(filename) && readJson(filename).complete === true;
    return { planId: plan.id, folder: plan.folder, configuration: plan.configuration,
      representativeUnit: plan.representativeUnit, floorVariant: plan.floorVariant,
      panoramaCount: plan.entries.length, complete, manifest: relative(plan.folder, "plan.json"),
      coordinates: relative(plan.folder, plan.coordinateFile) };
  });
  const complete = records.every(plan => plan.complete);
  save(path.join(outputRoot, "manifest.json"), { schemaVersion: 1, complete, updatedAt: new Date().toISOString(),
    planCount: records.length, panoramaCount: plans.reduce((count, plan) => count + plan.entries.length, 0),
    completedPlanCount: records.filter(plan => plan.complete).length,
    tileSettings: { width: WIDTH, height: HEIGHT, cols: COLS, rows: ROWS, tileWidth: WIDTH / COLS, tileHeight: HEIGHT / ROWS,
      tileFormat: "jpg", jpegQuality: 95, chromaSubsampling: "4:4:4", previewWidth: 2000, previewJpegQuality: 90 },
    nasAccess: "read-only", plans: records });
}

function generate(plan) {
  return new Promise((resolve, reject) => {
    const logPath = path.join(outputRoot, plan.folder, "generation.log");
    assertLocalOutput(logPath);
    const log = fs.openSync(logPath, "a");
    const child = spawn(process.execPath, ["--import", "tsx", path.join(project, "scripts/generate-panos.ts")], {
      cwd: project, windowsHide: true, stdio: ["ignore", log, "pipe"],
      env: { ...process.env, PANO_INPUT: plan.input, PANO_OUTPUT: path.join(outputRoot, plan.folder), PANO_TILE_CONCURRENCY: String(TILE_CONCURRENCY) },
    });
    child.stderr.on("data", bytes => { fs.writeSync(log, bytes); process.stderr.write(bytes); });
    child.once("error", error => { fs.closeSync(log); reject(error); });
    child.once("exit", code => { fs.closeSync(log); code === 0 ? resolve() : reject(new Error(`${plan.id}: panorama generator exited ${code}; see ${logPath}`)); });
  });
}

async function verifyPlan(plan) {
  const folder = path.join(outputRoot, plan.folder);
  const savedPlan = readJson(path.join(folder, "plan.json"));
  if (json({ ...savedPlan, complete: false }) !== json(planManifest(plan))) throw new Error("Plan index/source fingerprint mismatch: " + plan.id);
  for (const file of plan.originals) if (!fs.readFileSync(path.join(folder, file.name)).equals(file.bytes)) throw new Error("Original metadata copy mismatch: " + plan.id + "/" + file.name);
  for (const entry of plan.entries) {
    const sourceStat = fs.statSync(path.join(plan.input, entry.sourceImage));
    if (sourceStat.size !== entry.sourceSize || sourceStat.mtimeMs !== entry.sourceMtimeMs) throw new Error("Local source changed during processing: " + entry.sourceImage);
    const pano = path.join(folder, entry.panoFolder), tiles = path.join(pano, "tiles");
    const meta = readJson(path.join(pano, "meta.json"));
    if (meta.width !== WIDTH || meta.height !== HEIGHT || meta.cols !== COLS || meta.rows !== ROWS || meta.tileWidth !== WIDTH / COLS || meta.tileHeight !== HEIGHT / ROWS || meta.tileFormat !== "jpg" || meta.tileUrl !== "tiles/tile_{col}_{row}.jpg") throw new Error("Invalid tile metadata: " + pano);
    if (json(readJson(path.join(pano, "coordinates.json"))) !== json(entry.node)) throw new Error("Coordinate mismatch: " + pano);
    const files = fs.readdirSync(tiles);
    if (files.length !== COLS * ROWS) throw new Error("Incorrect tile count/partial files: " + pano);
    for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) {
      const name = `tile_${col}_${row}.jpg`;
      if (!files.includes(name) || fs.statSync(path.join(tiles, name)).size <= 0) throw new Error("Missing/empty tile: " + pano + "/" + name);
    }
    const preview = await sharp(path.join(pano, "preview.jpg")).metadata();
    if (preview.format !== "jpeg" || preview.width !== 2000 || preview.height !== 1000) throw new Error("Invalid preview: " + pano);
    for (const name of ["tile_0_0.jpg", "tile_15_0.jpg", "tile_0_7.jpg", "tile_15_7.jpg"]) {
      const info = await sharp(path.join(tiles, name)).metadata();
      if (info.format !== "jpeg" || info.width !== WIDTH / COLS || info.height !== HEIGHT / ROWS) throw new Error("Invalid corner tile: " + pano + "/" + name);
    }
  }
}

async function main() {
  const started = Date.now();
  const plans = await audit();
  const selected = selectedPlan ? plans.filter(plan => plan.id === selectedPlan) : plans;
  if (!selected.length) throw new Error("Plan not found: " + selectedPlan);
  console.log(`AUDIT PASS: ${plans.length} plans, ${plans.reduce((count, plan) => count + plan.entries.length, 0)} matched panoramas, all ${WIDTH} x ${HEIGHT}. NAS read-only.`);
  if (auditOnly) return;
  assertLocalOutput(outputRoot);
  const ownerFile = path.join(outputRoot, "generation.json");
  if (fs.existsSync(outputRoot) && !fs.existsSync(ownerFile) && fs.readdirSync(outputRoot).length) throw new Error("Refusing an unowned, nonempty output folder.");
  if (fs.existsSync(ownerFile) && readJson(ownerFile).owner !== OWNER) throw new Error("Output ownership mismatch.");
  if (verifyOnly && !fs.existsSync(ownerFile)) throw new Error("Generate the output before verifying it.");
  if (!verifyOnly) {
    ensureOutput(outputRoot);
    if (!fs.existsSync(ownerFile)) save(ownerFile, { owner: OWNER, createdAt: new Date().toISOString(), generator: "scripts/generate-panos.ts" });
    preserve(path.join(outputRoot, "README.txt"), Buffer.from(
      "TULA bare-shell panorama tiles\n\n" +
      "manifest.json indexes every unique plan. Original plan folder names are preserved.\n" +
      "Each plan contains its original NAS JSON/CSV (byte-for-byte copies), plus plan.json mapping every original node to its PANO folder.\n" +
      "Each PANO folder contains preview.jpg, meta.json, coordinates.json and tiles/tile_{col}_{row}.jpg.\n" +
      "coordinates.json preserves the original export record, including position, yaw/pitch/roll, frame and direction vectors. Units are NOT converted.\n" +
      "Coordinate image names are matched by basename to the source images. No nodes or room names are guessed.\n" +
      `Tiles: full ${WIDTH} x ${HEIGHT} source, 16 x 8 grid, ${WIDTH / COLS} x ${HEIGHT / ROWS} JPEG, quality 95, 4:4:4. Preview: 2000 x 1000 JPEG, quality 90.\n` +
      "NAS is read-only. Source panoramas are not moved, modified or deleted. Nothing is uploaded and the app is not integrated.\n\n" +
      "Resume: node scripts/prepare-bareshell-plan-panos.mjs\nAudit sources: node scripts/prepare-bareshell-plan-panos.mjs --audit\nVerify output: node scripts/prepare-bareshell-plan-panos.mjs --verify\n", "utf8"));
    writeIndex(plans);
  }
  let nextPlan = 0, failure;
  const processPlan = async (plan, index) => {
    console.log(`\n[PLAN ${index + 1}/${selected.length}] ${plan.folder}`);
    const folder = path.join(outputRoot, plan.folder), manifestPath = path.join(folder, "plan.json");
    if (!verifyOnly) {
      ensureOutput(folder);
      if (fs.existsSync(manifestPath) && readJson(manifestPath).sourceFingerprint !== plan.sourceFingerprint) throw new Error("Sources changed since generation; refusing to reuse tiles for " + plan.id);
      for (const file of plan.originals) preserve(path.join(folder, file.name), file.bytes);
      for (const entry of plan.entries) {
        ensureOutput(path.join(folder, entry.panoFolder));
        assertLocalOutput(path.join(folder, entry.panoFolder, "tiles"));
        preserve(path.join(folder, entry.panoFolder, "coordinates.json"), Buffer.from(json(entry.node)));
      }
      if (!fs.existsSync(manifestPath) || !readJson(manifestPath).complete) save(manifestPath, planManifest(plan));
      // Reuse the existing, resumable panorama generator without changing its settings.
      await generate(plan);
    }
    await verifyPlan(plan);
    if (!verifyOnly) { save(manifestPath, planManifest(plan, true)); writeIndex(plans); }
    console.log(`[VERIFIED] ${plan.id}: ${plan.entries.length} panoramas, ${plan.entries.length * COLS * ROWS} nonempty tiles, coordinate copies matched.`);
  };
  console.log(`Processing ${Math.min(PLAN_CONCURRENCY, selected.length)} plans at a time, ${TILE_CONCURRENCY} tile workers per plan. Detailed logs stay in each plan's generation.log.`);
  await Promise.all(Array.from({ length: Math.min(PLAN_CONCURRENCY, selected.length) }, async () => {
    while (nextPlan < selected.length && !failure) {
      const index = nextPlan++;
      try { await processPlan(selected[index], index); } catch (error) { failure = error; }
    }
  }));
  if (failure) throw failure;
  // Re-read the NAS originals to confirm they still match the read-only snapshot.
  for (const plan of selected) for (const original of plan.originals) if (!fs.readFileSync(path.join(coordinatesRoot, plan.folder, original.name)).equals(original.bytes)) throw new Error("NAS metadata changed externally during generation: " + plan.id);
  const report = { status: "complete", verifiedAt: new Date().toISOString(), verifiedPlans: selected.length,
    verifiedPanoramas: selected.reduce((count, plan) => count + plan.entries.length, 0),
    verifiedNonemptyTiles: selected.reduce((count, plan) => count + plan.entries.length * COLS * ROWS, 0),
    cornerTileDimensionsCheckedPerPano: 4, originalMetadataCopiesIdentical: true, nasMetadataUnchanged: true,
    uploaded: false, appIntegrated: false, elapsedSeconds: Math.round((Date.now() - started) / 1000) };
  save(path.join(outputRoot, selectedPlan ? `verification-${selectedPlan}.json` : "verification.json"), report);
  console.log("\n" + JSON.stringify(report, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
