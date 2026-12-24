import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";

// Read-only: ListObjectsV2 + GET through the app's existing signed media API.
// No S3 writes, deletes or synchronization. Never log signed URLs/credentials.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const root = path.join(project, "data/interior-bareshell-48-plans-v1");
const manifest = JSON.parse(await fs.readFile(path.join(root, "manifest.json"), "utf8"));
const origin = process.argv[2] || "http://localhost:3000";
const execute = promisify(execFile);
console.log("Listing uploaded panorama tiles, previews and metadata (read-only)…");
const { stdout } = await execute("aws", ["s3api", "list-objects-v2",
  "--bucket", manifest.r2Bucket, "--prefix", manifest.r2Prefix,
  "--profile", "r2", "--endpoint-url", "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com",
  "--region", "auto", "--output", "json"], { maxBuffer: 128 * 1024 * 1024 });
const objects = JSON.parse(stdout).Contents || [];
const remoteByKey = new Map(objects.map(object => [object.Key, object]));
let expected = 0;
const missing = [];
const samples = [];
for (const record of manifest.plans) {
  const plan = JSON.parse(await fs.readFile(path.join(root, record.manifest), "utf8"));
  for (const pano of plan.panos) {
    const base = `${record.assetKeyPrefix}${pano.panoFolder}/`;
    const files = ["meta.json", "preview.jpg"];
    for (let col = 0; col < manifest.tileSettings.cols; col++) {
      for (let row = 0; row < manifest.tileSettings.rows; row++) files.push(`tiles/tile_${col}_${row}.jpg`);
    }
    for (const file of files) {
      expected++;
      if (!remoteByKey.get(base + file)?.Size) missing.push(base + file);
    }
  }
  // Verify first/last positions, including encoded spaces, '+' and '&' paths.
  for (const pano of [plan.panos[0], plan.panos.at(-1)]) {
    for (const file of ["meta.json", "preview.jpg", "tiles/tile_0_0.jpg", "tiles/tile_15_7.jpg"]) {
      samples.push({ key: `${record.assetKeyPrefix}${pano.panoFolder}/${file}`, file });
    }
  }
}
console.log(JSON.stringify({ remoteObjects: objects.length, expectedObjects: expected,
  missing: missing.length, firstMissing: missing.slice(0, 5), readOnly: true }));
assert.equal(missing.length, 0, "Upload is incomplete; no remote changes were made.");
assert.equal(expected, 124800);

let verified = 0;
for (let start = 0; start < samples.length; start += 32) {
  const batch = samples.slice(start, start + 32);
  const response = await fetch(`${origin}/api/sign-asset`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keys: batch.map(sample => sample.key) }), signal: AbortSignal.timeout(60000),
  });
  assert(response.ok, `Signing API HTTP ${response.status}`);
  const payload = await response.json();
  let cursor = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < batch.length) {
      const sample = batch[cursor++];
      const url = payload.urls?.[sample.key];
      assert(url, `Missing signed media key: ${sample.key}`);
      const remote = await fetch(url, { headers: { Referer: `${new URL(origin).origin}/` }, signal: AbortSignal.timeout(60000) });
      assert(remote.ok, `Media HTTP ${remote.status}: ${sample.key}`);
      const bytes = Buffer.from(await remote.arrayBuffer());
      assert.equal(bytes.length, remoteByKey.get(sample.key).Size, sample.key);
      // Local generated media is optional after upload. Compare byte-for-byte
      // when available, otherwise validate listing/delivery and JSON shape.
      const relative = sample.key.slice(manifest.r2Prefix.length);
      const localFile = path.join(project, "public", manifest.packageName, relative);
      const local = await fs.readFile(localFile).catch(error => { if (error.code === "ENOENT") return null; throw error; });
      if (local) assert.equal(createHash("sha256").update(bytes).digest("hex"), createHash("sha256").update(local).digest("hex"), sample.key);
      if (sample.file === "meta.json") {
        const meta = JSON.parse(bytes.toString("utf8"));
        assert.equal(meta.width, 12288); assert.equal(meta.height, 6144);
        assert.equal(meta.cols, 16); assert.equal(meta.rows, 8);
      } else assert(remote.headers.get("content-type")?.startsWith("image/jpeg"), sample.key);
      verified++;
    }
  }));
  console.log(`Signed delivery verified: ${verified}/${samples.length}`);
}
console.log(JSON.stringify({ plans: manifest.plans.length, panoramas: manifest.panoramaCount,
  allExpectedRemoteKeysPresent: true, verifiedMediaSamples: verified, readOnly: true }, null, 2));
