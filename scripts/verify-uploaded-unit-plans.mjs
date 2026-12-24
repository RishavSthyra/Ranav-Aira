import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

// Read-only end-to-end check through the same signed-asset API used by SignedImage.
// Never log signed URLs, credentials or response bodies.
const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await fs.readFile(path.join(project, "data/unit-plan-assets.json"), "utf8"));
const origin = process.argv[2] || "http://localhost:3000";
assert.equal(manifest.assetBaseUrl, "https://cdn.sthyra.com/TULA/Images/unit-plans");
assert.equal(manifest.assets.length, 48);
const urls = manifest.assets.map(asset => `${manifest.assetBaseUrl}/${asset.key.split("/").map(encodeURIComponent).join("/")}`);
const response = await fetch(`${origin}/api/sign-asset`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ keys: urls }), signal: AbortSignal.timeout(60000),
});
assert(response.ok, `Signed asset API returned ${response.status}`);
const payload = await response.json();
let cursor = 0, verified = 0, bytesRead = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < manifest.assets.length) {
    const index = cursor++;
    const asset = manifest.assets[index];
    const signedUrl = payload.urls?.[urls[index]];
    assert(signedUrl, `Missing signed URL for ${asset.r2Key}`);
    // Browser image requests include the app's Referer; the protected worker
    // intentionally rejects requests without an allowed app origin/referrer.
    const remote = await fetch(signedUrl, {
      headers: { Referer: `${new URL(origin).origin}/` },
      signal: AbortSignal.timeout(30000),
    });
    assert(remote.ok, `Uploaded image HTTP ${remote.status}: ${asset.r2Key}`);
    assert(remote.headers.get("content-type")?.startsWith("image/avif"), `Wrong media type: ${asset.r2Key}`);
    const bytes = Buffer.from(await remote.arrayBuffer());
    assert.equal(bytes.length, asset.avifBytes, `Uploaded size differs: ${asset.r2Key}`);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.avifSha256, `Uploaded content differs: ${asset.r2Key}`);
    verified++;
    bytesRead += bytes.length;
  }
}));
console.log(JSON.stringify({ verifiedUploadedImages: verified, allSha256Matched: true,
  delivery: "signed-cloudflare", MiB: +(bytesRead / 1048576).toFixed(2), deleted: false }, null, 2));
