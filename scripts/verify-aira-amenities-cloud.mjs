// Read-only CDN audit. Local files are only used to compare uploaded bytes.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const catalog = JSON.parse(await readFile("data/amenitiesPage.json", "utf8"));
const origin = "http://localhost:3000";
const assets = catalog.items.flatMap(item => [
  { url: item.videoSrc, local: `public/aira-amenities/amenity-videos/${item.id}.mp4`, type: "video/mp4" },
  { url: item.thumbnailSrc, local: `public/aira-amenities/first-frames/${item.id}.avif`, type: "image/avif" },
]);
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
let cursor = 0;
const results = [], failures = [];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < assets.length) {
    const asset = assets[cursor++];
    try {
      assert.equal(new URL(asset.url).origin, "https://cdn.sthyra.com");
      const local = await readFile(asset.local);
      const response = await fetch(asset.url, { headers: { Origin: origin }, signal: AbortSignal.timeout(45000) });
      assert.equal(response.status, 200, `HTTP status: ${asset.url}`);
      assert(response.headers.get("content-type")?.startsWith(asset.type), "Correct content type");
      const cors = response.headers.get("access-control-allow-origin");
      assert(cors === "*" || cors === origin, `CORS header: ${cors}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.length, local.length, "Uploaded byte length");
      assert.equal(hash(bytes), hash(local), "Uploaded content matches verified encode");
      let range = null;
      if (asset.type === "video/mp4") {
        const partial = await fetch(asset.url, { headers: { Origin: origin, Range: "bytes=0-1023" }, signal: AbortSignal.timeout(30000) });
        assert.equal(partial.status, 206, "Video byte-range support");
        assert.equal(partial.headers.get("content-range"), `bytes 0-1023/${bytes.length}`);
        assert(Buffer.from(await partial.arrayBuffer()).equals(local.subarray(0, 1024)), "Range content");
        range = true;
      }
      results.push({ url: asset.url, status: response.status, contentType: asset.type, bytes: bytes.length, sha256: hash(bytes), cors, range });
      console.log(`OK ${asset.url} (${bytes.length} bytes)`);
    } catch (error) {
      failures.push({ url: asset.url, error: error.message });
      console.error(`FAIL ${asset.url}: ${error.message}`);
    }
  }
}));
await mkdir("output", { recursive: true });
const report = { checkedAt: new Date().toISOString(), expected: assets.length, verified: results.length, results, failures };
await writeFile("output/aira-amenities-cloud-verification.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ verified: results.length, expected: assets.length, failures }));
if (failures.length) process.exitCode = 1;
