// Read-only CDN audit. The preparation manifest is independent of local pano files.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const folder = path.join(root, "output/clubhouse-v2");
const manifest = JSON.parse(await readFile(path.join(folder, "upload-manifest.json"), "utf8"));
const base = "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v2";
const origin = "https://ranav-aira.vercel.app";
assert.equal(manifest.length, 1820);
assert.equal(new Set(manifest.map(item => item.path)).size, 1820);
let cursor = 0;
let verified = 0;
let bytes = 0;
const failures = [];
const results = [];

async function check(item) {
  assert.match(item.path, /^CLUBHOUSE 01\.000(?:0[1-9]|1[0-4])\/(?:meta\.json|preview\.jpg|tiles\/tile_\d+_\d+\.jpg)$/);
  const url = `${base}/${item.path.split("/").map(encodeURIComponent).join("/")}`;
  const response = await fetch(url, { headers: { Origin: origin }, signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, "HTTP status");
  const cors = response.headers.get("access-control-allow-origin");
  assert(cors === "*" || cors === origin, "Production CORS");
  const json = item.path.endsWith(".json");
  assert(response.headers.get("content-type")?.startsWith(json ? "application/json" : "image/jpeg"), "Content type");
  const body = Buffer.from(await response.arrayBuffer());
  assert.equal(body.length, item.bytes, "Decoded object bytes");
  assert.equal(createHash("sha256").update(body).digest("hex"), item.sha256, "SHA-256 matches prepared asset");
  if (json) {
    const meta = JSON.parse(body.toString("utf8"));
    assert.deepEqual(meta, {
      width: 8640, height: 4320, cols: 16, rows: 8, tileWidth: 540, tileHeight: 540,
      preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg",
    });
    const localResponse = await fetch(url, { headers: { Origin: "http://localhost:3000" }, signal: AbortSignal.timeout(30000) });
    assert.equal(localResponse.status, 200);
    const localCors = localResponse.headers.get("access-control-allow-origin");
    assert(localCors === "*" || localCors === "http://localhost:3000", "Development CORS");
    await localResponse.arrayBuffer();
  } else {
    const preview = item.path.endsWith("preview.jpg");
    const image = sharp(body, { failOn: "error" });
    const meta = await image.metadata();
    assert.equal(meta.width, preview ? 2000 : 540);
    assert.equal(meta.height, preview ? 1000 : 540);
    await image.raw().toBuffer();
  }
  return { path: item.path, bytes: body.length, sha256: item.sha256 };
}

await Promise.all(Array.from({ length: 12 }, async () => {
  while (cursor < manifest.length) {
    const item = manifest[cursor++];
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await check(item);
        results.push(result);
        bytes += result.bytes;
        verified++;
        lastError = undefined;
        if (verified % 260 === 0) console.log(`Verified ${verified}/${manifest.length} CDN objects`);
        break;
      } catch (error) { lastError = error; }
    }
    if (lastError) {
      failures.push({ path: item.path, error: lastError.message });
      console.error(`FAIL ${item.path}: ${lastError.message}`);
    }
  }
}));

await mkdir(folder, { recursive: true });
await writeFile(path.join(folder, "cloud-verification.json"), JSON.stringify({
  checkedAt: new Date().toISOString(), base, origin, expected: manifest.length, verified, bytes,
  failures, results,
}, null, 2) + "\n");
console.log(JSON.stringify({ expected: manifest.length, verified, bytes, failures }));
if (failures.length) process.exitCode = 1;
