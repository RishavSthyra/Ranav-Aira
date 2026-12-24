import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

// Local data preparation only. No NAS access, network requests, uploads or deletions.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageName = "interior-bareshell-48-plans-v1";
const mediaRoot = path.join(project, "public", packageName);
const dataParent = fs.realpathSync(path.join(project, "data"));
const dataRoot = path.join(dataParent, packageName);
const bucket = "sthyra-assets";
const prefix = `TULA/Panos/${packageName}`;
const cdnBaseUrl = `https://cdn.sthyra.com/${prefix}/`;
const endpoint = "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com";
const includePatterns = ["*/PANO.*/tiles/tile_*.jpg", "*/PANO.*/preview.jpg", "*/PANO.*/meta.json"];
const verifyOnly = process.argv.includes("--verify");
assert(process.argv.slice(2).every(arg => arg === "--verify"), "Usage: node scripts/organize-bareshell-pano-data.mjs [--verify]");
const readJson = filename => JSON.parse(fs.readFileSync(filename, "utf8").replace(/^\uFEFF/, ""));
const jsonBytes = value => Buffer.from(JSON.stringify(value, null, 2) + "\n");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const outputs = new Map();

function safeChild(root, relativeName) {
  const resolved = path.resolve(root, relativeName);
  assert(resolved.startsWith(root + path.sep), `Path outside expected folder: ${relativeName}`);
  return resolved;
}

function queue(relativeName, bytes) {
  const filename = safeChild(dataRoot, relativeName);
  // Never follow output symlinks/junctions outside the local data directory.
  for (let current = filename; current !== dataParent; current = path.dirname(current)) {
    assert(current.startsWith(dataParent + path.sep), `Not in data directory: ${current}`);
    if (fs.existsSync(current)) assert(!fs.lstatSync(current).isSymbolicLink(), `Refusing output symlink/junction: ${current}`);
  }
  assert(!outputs.has(filename), `Duplicate data file: ${filename}`);
  outputs.set(filename, Buffer.from(bytes));
}

const sourceIndex = readJson(path.join(mediaRoot, "manifest.json"));
const verification = readJson(path.join(mediaRoot, "verification.json"));
assert(sourceIndex.complete && sourceIndex.planCount === 48 && sourceIndex.panoramaCount === 960, "Expected the completed 48-plan tile package.");
assert(verification.status === "complete" && verification.verifiedPlans === 48 && verification.verifiedPanoramas === 960, "Tile package has not passed full generation verification.");
assert.equal(sourceIndex.plans.length, sourceIndex.planCount);
const records = [], planIds = new Set(), nodeIds = new Set();
let panoramaCount = 0, tileCount = 0, assetCount = 0, assetBytes = 0;
function checkAsset(relativeName) {
  const filename = safeChild(mediaRoot, relativeName);
  assert(fs.statSync(filename).isFile(), `Not an asset file: ${filename}`);
  const size = fs.statSync(filename).size;
  assert(size > 0, `Empty asset: ${filename}`);
  assetCount++;
  assetBytes += size;
}

for (const record of sourceIndex.plans) {
  assert(!planIds.has(record.planId), `Duplicate plan: ${record.planId}`);
  planIds.add(record.planId);
  const plan = readJson(safeChild(mediaRoot, record.manifest));
  assert(plan.complete && plan.planId === record.planId && plan.folderName === record.folder, `Plan mapping mismatch: ${record.planId}`);
  assert.equal(plan.panos.length, record.panoramaCount);
  const originalBytes = fs.readFileSync(safeChild(mediaRoot, `${record.folder}/${plan.coordinateFile}`));
  const nodes = JSON.parse(originalBytes.toString("utf8").replace(/^\uFEFF/, ""));
  assert.equal(nodes.length, plan.panos.length);
  assert.equal(sha256(originalBytes), plan.coordinateSha256);
  for (const original of plan.originalMetadataFiles) {
    assert(/^[^/\\]+\.(?:json|csv)$/i.test(original.name), "Unexpected original metadata name.");
    const bytes = fs.readFileSync(safeChild(mediaRoot, `${record.folder}/${original.name}`));
    assert.equal(sha256(bytes), original.sha256, `Original metadata changed: ${original.name}`);
    queue(`${record.folder}/${original.name}`, bytes);
  }

  let tileLayout;
  const panos = plan.panos.map((pano, index) => {
    assert(!nodeIds.has(pano.id), `Duplicate panorama ID: ${pano.id}`);
    nodeIds.add(pano.id);
    const { sourceImage, panoFolder, meta, preview, coordinates, tileUrl, ...node } = pano;
    // JSON serialization normalizes numeric -0 to 0; original export bytes stay untouched.
    assert.deepEqual(node, JSON.parse(JSON.stringify(nodes[index])), `Coordinate data differs: ${pano.id}`);
    assert(/^PANO\.\d{5}$/.test(panoFolder), `Invalid pano folder: ${panoFolder}`);
    assert.equal(meta, `${panoFolder}/meta.json`);
    assert.equal(preview, `${panoFolder}/preview.jpg`);
    assert.equal(tileUrl, `${panoFolder}/tiles/tile_{col}_{row}.jpg`);
    assert.deepEqual(readJson(safeChild(mediaRoot, `${record.folder}/${coordinates}`)), node);
    const layout = readJson(safeChild(mediaRoot, `${record.folder}/${meta}`));
    if (tileLayout) assert.deepEqual(layout, tileLayout, "Tile layouts differ within a plan.");
    else tileLayout = layout;
    for (const [key, value] of Object.entries({ width: 12288, height: 6144, cols: 16, rows: 8, tileWidth: 768, tileHeight: 768, tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg", preview: "preview.jpg" })) {
      assert.equal(layout[key], value, `Invalid tile layout: ${pano.id}/${key}`);
    }
    checkAsset(`${record.folder}/${meta}`);
    checkAsset(`${record.folder}/${preview}`);
    const actualTiles = fs.readdirSync(safeChild(mediaRoot, `${record.folder}/${panoFolder}/tiles`));
    assert.equal(actualTiles.length, layout.cols * layout.rows, `Unexpected tile directory contents: ${pano.id}`);
    for (let row = 0; row < layout.rows; row++) for (let col = 0; col < layout.cols; col++) {
      checkAsset(`${record.folder}/${panoFolder}/tiles/tile_${col}_${row}.jpg`);
      tileCount++;
    }
    panoramaCount++;
    // Retain every original coordinate field; all media paths resolve against assetBaseUrl.
    // Export timeline 'frame' is NOT the PANO folder number. Use this explicit mapping.
    return { ...node, sourceImage, panoFolder, meta, preview, tileUrl };
  });
  const assetKeyPrefix = `${prefix}/${record.folder}/`;
  const assetBaseUrl = cdnBaseUrl + encodeURIComponent(record.folder) + "/";
  const localPlan = {
    schemaVersion: 1, planId: plan.planId, configuration: plan.configuration,
    representativeUnit: plan.representativeUnit, floorVariant: plan.floorVariant,
    folderName: plan.folderName, panoramaCount: panos.length,
    coordinateFile: plan.coordinateFile, originalMetadataFiles: plan.originalMetadataFiles,
    coordinateSha256: plan.coordinateSha256, sourceFingerprint: plan.sourceFingerprint,
    coordinateNote: plan.coordinates, assetKeyPrefix, assetBaseUrl, tileLayout, panos,
  };
  const manifest = `${record.folder}/plan.json`;
  queue(manifest, jsonBytes(localPlan));
  records.push({ planId: plan.planId, configuration: plan.configuration,
    representativeUnit: plan.representativeUnit, floorVariant: plan.floorVariant,
    panoramaCount: panos.length, manifest, coordinates: `${record.folder}/${plan.coordinateFile}`,
    assetKeyPrefix, assetBaseUrl });
}
assert.equal(panoramaCount, sourceIndex.panoramaCount);
assert.equal(tileCount, verification.verifiedNonemptyTiles);
assert.equal(assetCount, tileCount + panoramaCount * 2);
queue("manifest.json", jsonBytes({
  schemaVersion: 1, packageName, planCount: records.length, panoramaCount,
  dataLocation: "local-project-data", r2Bucket: bucket, r2Prefix: prefix + "/", cdnBaseUrl,
  tileSettings: sourceIndex.tileSettings,
  upload: { includePatterns, tileCount, previewCount: panoramaCount, tileMetadataCount: panoramaCount,
    assetCount, assetBytes, includesFullPanoramas: false, includesCoordinateExports: false },
  plans: records,
}));
const upload = `aws s3 sync "${mediaRoot}" "s3://${bucket}/${prefix}/" --endpoint-url "${endpoint}" --profile r2 --region auto --exclude "*" ${includePatterns.map(pattern => `--include "${pattern}"`).join(" ")} --no-progress`;
queue("README.txt", Buffer.from([
  "TULA bare-shell plan data - LOCAL DATA / R2 TILED MEDIA", "",
  "manifest.json indexes all 48 plan types. Each original type/unit/floor folder contains:",
  "  plan.json - app-ready coordinates, explicit PANO mapping, tile layout and media base URLs.",
  "  <unit>_panoramas.json - byte-for-byte original coordinate export.",
  "  <unit>_panoramas_frame_manifest.csv - byte-for-byte original timeline export.", "",
  "Use each plan's assetBaseUrl + pano.meta / pano.preview / pano.tileUrl for CDN media.",
  "Folder components are URL-encoded in assetBaseUrl; R2 keys retain the original folder names.",
  "Replace {col}/{row} in tileUrl with the tile coordinates. Tile layout is also embedded locally.",
  "Coordinates/angles are unchanged. No room names, apartment memberships or floor assignments were inferred.",
  "The export's frame is a TIMELINE FRAME, not its PANO folder number; use panoFolder.", "",
  `R2 destination: s3://${bucket}/${prefix}/`,
  `Upload selection: ${tileCount} JPEG tiles, ${panoramaCount} small previews, ${panoramaCount} tile-layout JSON files.`,
  "No full panoramas, coordinate exports, plan indices, CSVs or generation logs are uploaded.",
  "meta.json is only the tiny tile layout, not the original coordinate export.",
  "The old metadata copies inside public are preserved for generation verification and excluded from upload.",
  "Nothing is deleted locally, on the NAS or remotely. This preparation script does not access the NAS/network.",
  "Application routing: lib/unit-interior-tours.ts uses the canonical tower/flat/floor schedule.",
  "Only C-03/C-04 on G, 2, 4, 6, 8, 10 and 12 keep the existing furnished + bare-shell tours (14 units).",
  "The other 280 units use their exact new bare-shell variant (47 packages; P33 remains preserved).",
  "Public floor 14 uses the upper odd-floor variant. A matching type name alone never selects a tour.",
  "Minimaps use the same corrected unit-plan images as flat details, with 20 clickable panorama POIs.",
  "Image alignment: data/unit-interior-minimaps.json (approximate foyer/entrance registration; Tower D rotated -13 degrees).",
  "Point labels are numbered; no room names were inferred. Navigation uses spatial neighbors, not export-list order.",
  "Read-only cloud/media check: node scripts/verify-unit-interior-panos.mjs http://localhost:3000",
  "Routing/data tests: npx tsx --test lib/unit-interior-tours.test.ts", "",
  "Preview the upload without changing R2:", upload + " --dryrun", "",
  "Upload (does not delete objects; can update matching destination keys):", upload, "",
  "Recreate/verify local data:",
  "node scripts/organize-bareshell-pano-data.mjs",
  "node scripts/organize-bareshell-pano-data.mjs --verify", "",
  "References: https://developers.cloudflare.com/r2/examples/aws/aws-cli/",
  "https://docs.aws.amazon.com/cli/latest/reference/s3/sync.html", "",
].join("\n")));

// Validate all targets before any writes; never overwrite a differing existing file.
for (const [filename, bytes] of outputs) {
  if (fs.existsSync(filename)) assert(fs.readFileSync(filename).equals(bytes), `Existing local data differs; nothing overwritten: ${filename}`);
  else assert(!verifyOnly, `Missing local data: ${filename}`);
}
let createdFiles = 0;
if (!verifyOnly) for (const [filename, bytes] of outputs) {
  if (fs.existsSync(filename)) continue;
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  fs.writeFileSync(filename, bytes, { flag: "wx" });
  createdFiles++;
}
for (const [filename, bytes] of outputs) assert(fs.readFileSync(filename).equals(bytes));
console.log(JSON.stringify({ status: verifyOnly ? "verified" : "prepared", dataRoot,
  planCount: records.length, panoramaCount, tileCount, uploadObjects: assetCount,
  uploadGiB: Number((assetBytes / 1024 ** 3).toFixed(3)), localDataFiles: outputs.size,
  createdFiles, uploaded: false, deleted: false, nasAccessed: false, appIntegrated: false }, null, 2));
