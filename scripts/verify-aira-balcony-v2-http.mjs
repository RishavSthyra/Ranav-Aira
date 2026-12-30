import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import sharp from "sharp";

const manifest = JSON.parse(await fs.readFile("data/aira-balcony-panos-v2.json", "utf8"));
const origin = process.env.AIRA_TEST_ORIGIN ?? "http://localhost:3000";
const base = process.env.AIRA_BALCONY_TEST_BASE ?? "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v2";
const proof = JSON.parse(await fs.readFile("output/aira-balconies-v2/upload-manifest.json", "utf8"));
const byPath = new Map(proof.objects.map(file => [file.path, file]));
let checked = 0;
// Verify actual HTTP delivery, not only SSR links. Complete byte/pixel checks
// for all 24,700 local files are handled by verify-aira-balcony-v2.mjs.
for (let start = 0; start < manifest.panoramas.length; start += 4) {
  await Promise.all(manifest.panoramas.slice(start, start + 4).map(async pano => {
    const files = ["meta.json", "preview.jpg", "tiles/tile_0_0.jpg", "tiles/tile_15_7.jpg"];
    for (const file of files) {
      const url = new URL(`${base}/${pano.panoId}/${file}`, origin).href;
      const response = await fetch(url, { headers: { Origin: origin }, signal: AbortSignal.timeout(60000) });
      assert.equal(response.status, 200, url);
      const bytes = Buffer.from(await response.arrayBuffer());
      const expected = byPath.get(`${pano.panoId}/${file}`);
      assert(expected, `Missing preparation proof: ${pano.panoId}/${file}`);
      assert.equal(bytes.length, expected.bytes, `Wrong HTTP length: ${url}`);
      assert.equal(createHash("sha256").update(bytes).digest("hex"), expected.sha256, `Wrong HTTP bytes: ${url}`);
      if (new URL(url).origin !== new URL(origin).origin) {
        const cors = response.headers.get("access-control-allow-origin");
        assert(cors === "*" || cors === origin, `CORS denied: ${url}`);
      }
      if (file === "meta.json") assert.equal(JSON.parse(bytes.toString()).cols, 16);
      else {
        assert.match(response.headers.get("content-type") ?? "", /image\/jpeg/);
        const metadata = await sharp(bytes).metadata();
        assert.deepEqual([metadata.width, metadata.height], file === "preview.jpg" ? [2000, 1000] : [540, 540], url);
        await sharp(bytes).raw().toBuffer();
      }
      checked++;
    }
  }));
  if ((start + 4) % 20 === 0) console.log(`HTTP media checked ${start + 4}/${manifest.panoramas.length} views`);
}
console.log(JSON.stringify({ views: manifest.panoramas.length, successfulHttpFiles: checked, exactPreparedHashes: true }));
