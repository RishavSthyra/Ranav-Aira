import { readFile, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
const out = await mkdtemp(path.join(tmpdir(), "tula-nav-inspect-"));
console.log(out);
for (const id of ["3-5bhk", "4bhk"]) {
  const tour = JSON.parse(await readFile(`data/interior-furnished-v1/${id}/tour.json`, "utf8"));
  console.log(id, tour.panos.map(p => `${p.image_filename}: ${p.x},${p.y} yaw ${p.yaw}`).join("\n"));
  const keys = tour.panos.map(p => `${tour.assetBasePath}/${p.panoFolder}/preview.jpg`);
  const signed = await fetch("http://localhost:3000/api/sign-asset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) }).then(r => r.json());
  const buffers = await Promise.all(keys.map(async key => {
    const r = await fetch(signed.urls[key], { headers: { Referer: "http://localhost:3000/", Origin: "http://localhost:3000" } });
    if (!r.ok) throw new Error(`Preview failed ${r.status}`);
    return Buffer.from(await r.arrayBuffer());
  }));
  for (const [i, buffer] of buffers.entries()) await writeFile(path.join(out, `${id}-${i}-preview.jpg`), buffer);
  for (let start = 0; start < buffers.length; start += 6) {
    const subset = buffers.slice(start, start + 6);
    const composites = [];
    for (const [i, b] of subset.entries()) {
      const label = tour.panos[start + i];
      composites.push({ input: await sharp(b).resize(800, 400).toBuffer(), left: (i % 2) * 800, top: Math.floor(i / 2) * 440 + 40 });
      composites.push({ input: Buffer.from(`<svg width="800" height="40"><text x="10" y="28" fill="white" font-size="22">${label.image_filename} / yaw ${label.yaw}</text></svg>`), left: (i % 2) * 800, top: Math.floor(i / 2) * 440 });
    }
    await sharp({ create: { width: 1600, height: Math.ceil(subset.length / 2) * 440, channels: 3, background: "#222" } }).composite(composites).jpeg().toFile(path.join(out, `${id}-${start}.jpg`));
  }
}
const assets = JSON.parse(await readFile("data/unit-plan-assets.json", "utf8"));
console.log("candidate plans", assets.assets.filter(a => (a.tower === "A" && a.flats.includes("01")) || (a.tower === "A" && a.flats.includes("04"))).map(a => ({...a,source:undefined})));
