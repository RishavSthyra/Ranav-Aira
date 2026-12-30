// Read-only audit: compare every uploaded object with the prepared local batch.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const base = "https://cdn.sthyra.com/RANAV/AIRA/Panos/exterior-panos-v3";
const local = "public/exterior-panos-v3";
const origin = "https://ranav-aira.vercel.app";
const jobs = [];
for (let frame = 0; frame < 28; frame++) {
  const folder = `exterior panos.${String(frame).padStart(5, "0")}`;
  jobs.push(`${folder}/meta.json`, `${folder}/preview.jpg`);
  for (let col = 0; col < 16; col++) for (let row = 0; row < 8; row++) jobs.push(`${folder}/tiles/tile_${col}_${row}.jpg`);
}
let cursor = 0, verified = 0, bytes = 0;
const failures = [], results = [];
await Promise.all(Array.from({ length: 12 }, async () => {
  while (cursor < jobs.length) {
    const file = jobs[cursor++];
    let error;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const url = `${base}/${file.split("/").map(encodeURIComponent).join("/")}`;
        const response = await fetch(url, { headers: { Origin: origin }, signal: AbortSignal.timeout(30000) });
        assert.equal(response.status, 200, "HTTP status");
        assert(["*", origin].includes(response.headers.get("access-control-allow-origin")), "Production CORS");
        const json = file.endsWith(".json");
        assert(response.headers.get("content-type")?.startsWith(json ? "application/json" : "image/jpeg"), "Content type");
        const body = Buffer.from(await response.arrayBuffer());
        const expected = await readFile(`${local}/${file}`);
        const sha256 = createHash("sha256").update(body).digest("hex");
        assert.equal(body.length, expected.length, "Object size");
        assert.equal(sha256, createHash("sha256").update(expected).digest("hex"), "Exact uploaded bytes");
        if (json) {
          assert.deepEqual(JSON.parse(body), { width: 12288, height: 6144, cols: 16, rows: 8, tileWidth: 768, tileHeight: 768, preview: "preview.jpg", tileFormat: "jpg", tileUrl: "tiles/tile_{col}_{row}.jpg" });
          const dev = await fetch(url, { headers: { Origin: "http://localhost:3000" }, signal: AbortSignal.timeout(30000) });
          assert.equal(dev.status, 200);
          assert(["*", "http://localhost:3000"].includes(dev.headers.get("access-control-allow-origin")), "Development CORS");
          await dev.arrayBuffer();
        } else {
          const image = sharp(body, { failOn: "error" });
          const meta = await image.metadata(), preview = file.endsWith("preview.jpg");
          assert.equal(meta.width, preview ? 2000 : 768);
          assert.equal(meta.height, preview ? 1000 : 768);
          await image.raw().toBuffer();
        }
        verified++; bytes += body.length;
        results.push({ path: file, bytes: body.length, sha256 });
        if (verified % 260 === 0) console.log(`Verified ${verified}/${jobs.length} CDN objects`);
        error = undefined;
        break;
      } catch (failure) { error = failure; }
    }
    if (error) { failures.push({ path: file, error: error.message }); console.error(`FAIL ${file}: ${error.message}`); }
  }
}));
await mkdir("output/aira-exterior-v3", { recursive: true });
await writeFile("output/aira-exterior-v3/cloud-verification.json", JSON.stringify({ checkedAt: new Date().toISOString(), base, expected: jobs.length, verified, bytes, failures, results }, null, 2));
console.log(JSON.stringify({ expected: jobs.length, verified, bytes, failures }));
if (failures.length) process.exitCode = 1;
