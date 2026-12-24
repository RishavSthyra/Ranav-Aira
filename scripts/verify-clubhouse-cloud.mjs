// Read-only audit of every uploaded object. No uploads or remote mutations.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("public/clubhouse-panos-v1");
const base = "https://cdn.sthyra.com/RANAV/AIRA/Panos/clubhouse-panos-v1";
const origin = "http://localhost:3000";
async function list(folder) {
  const entries = await readdir(folder, { withFileTypes: true });
  const nested = await Promise.all(entries.map(entry => entry.isDirectory() ? list(path.join(folder, entry.name)) : path.join(folder, entry.name)));
  return nested.flat();
}
const files = (await list(root)).sort();
assert.equal(files.length, 6630, "51 panoramas: metadata + preview + 128 tiles each");
let cursor = 0, verified = 0, bytes = 0;
const results = [], failures = [];
async function check(file) {
  const relative = path.relative(root, file).replaceAll("\\", "/");
  const url = `${base}/${relative.split("/").map(encodeURIComponent).join("/")}`;
  const local = await readFile(file);
  const json = relative.endsWith(".json");
  const response = await fetch(url, { method: json ? "GET" : "HEAD", headers: { Origin: origin }, signal: AbortSignal.timeout(30000) });
  assert.equal(response.status, 200, "HTTP status");
  // Compressed JSON GET responses may omit Content-Length; compare decoded bytes below.
  if (!json) assert.equal(Number(response.headers.get("content-length")), local.length, "Object size");
  assert(response.headers.get("content-type")?.startsWith(json ? "application/json" : "image/jpeg"), "Content type");
  const cors = response.headers.get("access-control-allow-origin");
  assert(cors === "*" || cors === origin, "CORS allows walkthrough origin");
  const etag = response.headers.get("etag")?.replaceAll('"', "");
  const checksum = createHash("md5").update(local).digest("hex");
  if (json) {
    assert(Buffer.from(await response.arrayBuffer()).equals(local), "Metadata bytes");
    const meta = JSON.parse(local.toString());
    assert.equal(meta.width, 12288); assert.equal(meta.height, 6144);
    assert.equal(meta.cols * meta.rows, 128);
  } else if (etag !== checksum) {
    // Multipart or transformed ETags cannot be used as a content checksum.
    const full = await fetch(url, { headers: { Origin: origin }, signal: AbortSignal.timeout(30000) });
    assert.equal(full.status, 200);
    assert(Buffer.from(await full.arrayBuffer()).equals(local), "Image bytes");
  }
  return { relative, bytes: local.length, checksum, verification: json ? "GET bytes" : etag === checksum ? "size + ETag/MD5" : "GET bytes" };
}
await Promise.all(Array.from({ length: 16 }, async () => {
  while (cursor < files.length) {
    const file = files[cursor++];
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const result = await check(file);
        results.push(result); verified++; bytes += result.bytes; lastError = null;
        if (verified % 250 === 0) console.log(`Verified ${verified}/${files.length} objects`);
        break;
      } catch (error) { lastError = error; }
    }
    if (lastError) { failures.push({ file: path.relative(root, file), error: lastError.message }); console.error(`FAIL ${file}: ${lastError.message}`); }
  }
}));
const report = { checkedAt: new Date().toISOString(), base, expected: files.length, verified, bytes, failures, results };
await mkdir("output", { recursive: true });
await writeFile("output/clubhouse-cloud-verification.json", JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify({ expected: files.length, verified, bytes, failures }));
if (failures.length) process.exitCode = 1;
