import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Download only the two unchanged cameras omitted from the replacement batch.
// This does not upload anything or overwrite an existing non-identical file.
const manifest = JSON.parse(await fs.readFile("data/aira-balcony-panos-v2.json", "utf8"));
const output = path.resolve("public/aira-balcony-panos-v2");
const origin = "https://cdn.sthyra.com/RANAV/AIRA/Panos/aira-balcony-panos-v1";
const retained = manifest.panoramas.filter(pano => pano.renderVersion === 1);
assert.deepEqual(retained.map(pano => pano.camera), ["037", "049"]);
let objects = 0, bytes = 0;
const evidence = [];
for (const pano of retained) {
  const files = ["meta.json", "preview.jpg", ...Array.from({ length: 128 }, (_, index) =>
    `tiles/tile_${index % 16}_${Math.floor(index / 16)}.jpg`)];
  for (let start = 0; start < files.length; start += 6) {
    await Promise.all(files.slice(start, start + 6).map(async file => {
      const url = `${origin}/${pano.panoId}/${file}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      assert.equal(response.status, 200, url);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (file === "meta.json") {
        const meta = JSON.parse(buffer.toString("utf8"));
        assert.deepEqual([meta.width, meta.height, meta.cols, meta.rows], [8640, 4320, 16, 8]);
      } else {
        const metadata = await sharp(buffer).metadata();
        assert.deepEqual([metadata.format, metadata.width, metadata.height],
          ["jpeg", file === "preview.jpg" ? 2000 : 540, file === "preview.jpg" ? 1000 : 540], url);
        await sharp(buffer).raw().toBuffer();
      }
      const target = path.join(output, pano.panoId, file);
      assert(target.startsWith(output + path.sep));
      await fs.mkdir(path.dirname(target), { recursive: true });
      let existing;
      try { existing = await fs.readFile(target); } catch (error) { if (error.code !== "ENOENT") throw error; }
      if (existing) assert(existing.equals(buffer), `Refuse to overwrite different media: ${target}`);
      else await fs.writeFile(target, buffer, { flag: "wx" });
      objects++; bytes += buffer.length;
      evidence.push({ camera: pano.camera, path: `${pano.panoId}/${file}`, bytes: buffer.length,
        sha256: createHash("sha256").update(buffer).digest("hex") });
    }));
  }
  console.log(`Preserved unit ${pano.unit} / camera ${pano.camera}: 130 unchanged cloud objects`);
}
await fs.mkdir("output/aira-balconies-v2", { recursive: true });
await fs.writeFile("output/aira-balconies-v2/retained-cloud-files.json", JSON.stringify({ objects, bytes, files: evidence }, null, 2));
console.log(JSON.stringify({ objects, bytes }));
