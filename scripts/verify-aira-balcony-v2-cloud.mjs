// Read-only R2/CDN audit; uses the prepared hash manifest, not local pano files.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import sharp from "sharp";

const folder = "output/aira-balconies-v2";
const manifest = JSON.parse(await fs.readFile(`${folder}/upload-manifest.json`, "utf8"));
const expected = manifest.objects;
assert.equal(expected.length, 24700);
assert.equal(new Set(expected.map(file => file.path)).size, expected.length);
assert.equal(expected.reduce((total, file) => total + file.bytes, 0), 2560600207);
const base = "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v2";
const prefix = "RANAV/AIRA/Panos/aira-balcony-panos-v2/";
const origins = ["https://ranav-aira.vercel.app", "http://localhost:3000"];
const run = promisify(execFile);
console.log("Checking the complete R2 listing against the prepared upload manifest...");
const listing = await run("aws", ["s3api", "list-objects-v2", "--bucket", "sthyra-assets",
  "--prefix", prefix, "--endpoint-url", "https://2fe8b97f277d6ada48a33be5db19daa7.r2.cloudflarestorage.com",
  "--output", "json", "--no-cli-pager"], { maxBuffer: 64 * 1024 * 1024, windowsHide: true });
const remote = JSON.parse(listing.stdout).Contents ?? [];
const byPath = new Map(remote.map(file => [file.Key.slice(prefix.length), file]));
assert.equal(remote.length, expected.length, "Unexpected/missing R2 object count");
assert.equal(byPath.size, expected.length, "Duplicate R2 key");
for (const file of expected) {
  assert(byPath.has(file.path), `Missing R2 object: ${file.path}`);
  assert.equal(byPath.get(file.path).Size, file.bytes, `R2 size mismatch: ${file.path}`);
}
await fs.writeFile(`${folder}/r2-listing-verification.json`, JSON.stringify({
  checkedAt: new Date().toISOString(), prefix, objects: remote.length,
  bytes: remote.reduce((total, file) => total + file.Size, 0), allExpectedSizesMatch: true,
}, null, 2));
console.log(`All ${remote.length} R2 keys and sizes match. Checking every CDN body and production CORS...`);

sharp.concurrency(1);
sharp.cache(false);
let cursor = 0, verified = 0, bytes = 0, jpegDecodes = 0, developmentCorsChecks = 0;
const failures = [], results = [];
function checkHeaders(response, origin, json) {
  assert.equal(response.status, 200, "HTTP status");
  const cors = response.headers.get("access-control-allow-origin");
  assert(cors === "*" || cors === origin, `CORS denied for ${origin}: ${cors}`);
  assert(response.headers.get("content-type")?.startsWith(json ? "application/json" : "image/jpeg"), "Content type");
}
async function verify(file) {
  assert(!file.path.includes("..") && !file.path.startsWith("/"), "Invalid manifest path");
  const url = `${base}/${file.path.split("/").map(encodeURIComponent).join("/")}`;
  const json = file.path.endsWith("meta.json");
  const response = await fetch(url, { headers: { Origin: origins[0] }, signal: AbortSignal.timeout(45000) });
  checkHeaders(response, origins[0], json);
  const body = Buffer.from(await response.arrayBuffer());
  assert.equal(body.length, file.bytes, "CDN body length");
  assert.equal(createHash("sha256").update(body).digest("hex"), file.sha256, "SHA-256 differs from verified local asset");
  if (json) {
    assert.deepEqual(JSON.parse(body.toString("utf8")), {
      width: 8640, height: 4320, cols: 16, rows: 8, tileWidth: 540, tileHeight: 540,
      preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
    });
  } else {
    const preview = file.path.endsWith("preview.jpg");
    const image = sharp(body, { failOn: "error" });
    const metadata = await image.metadata();
    assert.deepEqual([metadata.width, metadata.height], preview ? [2000, 1000] : [540, 540]);
    await image.raw().toBuffer();
  }
  // Check actual, unmodified website URLs with both origins, including images
  // so a cached metadata-only CORS success cannot hide blocked WebGL textures.
  if (json || file.path.endsWith("preview.jpg") || /\/tile_(0_0|15_7)\.jpg$/.test(file.path)) {
    const local = await fetch(url, { headers: { Origin: origins[1] }, signal: AbortSignal.timeout(45000) });
    checkHeaders(local, origins[1], json);
    const localBody = Buffer.from(await local.arrayBuffer());
    assert.equal(createHash("sha256").update(localBody).digest("hex"), file.sha256, "Development CDN body differs");
    developmentCorsChecks++;
  }
  return { path: file.path, bytes: body.length, sha256: file.sha256 };
}
await Promise.all(Array.from({ length: 16 }, async () => {
  while (cursor < expected.length) {
    const file = expected[cursor++];
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await verify(file);
        results.push(result); bytes += result.bytes; verified++;
        if (!file.path.endsWith("meta.json")) jpegDecodes++;
        lastError = undefined;
        if (verified % 1300 === 0) console.log(`Verified ${verified}/${expected.length} CDN objects (SHA-256 + CORS)`);
        break;
      } catch (error) { lastError = error; }
    }
    if (lastError) {
      failures.push({ path: file.path, error: lastError.message });
      console.error(`FAIL ${file.path}: ${lastError.message}`);
    }
  }
}));
const result = { checkedAt: new Date().toISOString(), base, origins, expected: expected.length,
  verified, bytes, jpegDecodes, developmentCorsChecks, failures,
  results: results.sort((a, b) => a.path.localeCompare(b.path)) };
await fs.writeFile(`${folder}/cloud-verification.json`, JSON.stringify(result, null, 2));
console.log(JSON.stringify({ expected: expected.length, verified, bytes, jpegDecodes, developmentCorsChecks, failures }));
if (failures.length || verified !== expected.length || bytes !== manifest.totalBytes) process.exitCode = 1;
