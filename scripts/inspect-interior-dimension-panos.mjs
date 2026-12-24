import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

// Inspection copies only. Sources, NAS and R2 are never modified.
const origin = "http://localhost:3000";
const ids = process.argv.slice(2);
if (!ids.length) throw new Error("Supply plan IDs to inspect (e.g. P01 P02).");
const manifest = JSON.parse(await fs.readFile("data/interior-bareshell-48-plans-v2/manifest.json", "utf8"));
if (ids[0] === "all") ids.splice(0, 1, ...manifest.plans.map(plan => plan.planId));
const output = await fs.mkdtemp(path.join(os.tmpdir(), "tula-dimension-review-"));
console.log(output);
for (const id of ids) {
  const plan = manifest.plans.find(plan => plan.planId === id);
  if (!plan) throw new Error(`Unknown plan ${id}`);
  const data = JSON.parse(await fs.readFile(path.join("data/interior-bareshell-48-plans-v2", plan.manifest), "utf8"));
  const keys = data.panos.map(pano => `${plan.assetKeyPrefix}${pano.panoFolder}/preview.jpg`);
  const response = await fetch(`${origin}/api/sign-asset`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ keys }), signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Signing HTTP ${response.status}`);
  const { urls } = await response.json();
  const images = [], strips = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (cursor < keys.length) {
    const index = cursor++;
    const remote = await fetch(urls[keys[index]], {
      headers: { Referer: `${origin}/` }, signal: AbortSignal.timeout(60000),
    });
    if (!remote.ok) throw new Error(`${id} point ${index + 1}: HTTP ${remote.status}`);
    const buffer = Buffer.from(await remote.arrayBuffer());
    await fs.writeFile(path.join(output, `${id}-${String(index).padStart(2, "0")}.jpg`), buffer);
    const label = Buffer.from(`<svg width="1000" height="32"><rect width="100%" height="100%" fill="white"/><text x="12" y="23" font-family="Arial" font-size="20">${id} / Point ${index + 1} / ${data.panos[index].id}</text></svg>`);
    const image = await sharp(buffer).resize(1000, 500).extend({ top: 32, bottom: 0, left: 0, right: 0, background: "white" }).composite([{ input: label, top: 0, left: 0 }]).jpeg({ quality: 90 }).toBuffer();
    images[index] = image;
    const stripLabel = Buffer.from(`<svg width="1000" height="24"><rect width="100%" height="100%" fill="white"/><text x="12" y="19" font-family="Arial" font-size="18">${id} / Point ${index + 1}</text></svg>`);
    strips[index] = await sharp(buffer).resize(1000, 500).extract({ left: 0, top: 170, width: 1000, height: 200 }).extend({ top: 24, bottom: 0, left: 0, right: 0, background: "white" }).composite([{ input: stripLabel, left: 0, top: 0 }]).jpeg({ quality: 90 }).toBuffer();
    }
  }));
  await sharp({ create: { width: 2000, height: 2240, channels: 3, background: "white" } })
    .composite(strips.map((input, i) => ({ input, left: (i % 2) * 1000, top: Math.floor(i / 2) * 224 })))
    .jpeg({ quality: 90 }).toFile(path.join(output, `${id}-walls.jpg`));
  for (let start = 0; start < images.length; start += 4) {
    await sharp({ create: { width: 2000, height: 1064, channels: 3, background: "white" } })
      .composite(images.slice(start, start + 4).map((input, i) => ({ input, left: (i % 2) * 1000, top: Math.floor(i / 2) * 532 })))
      .jpeg({ quality: 90 }).toFile(path.join(output, `${id}-sheet-${start / 4 + 1}.jpg`));
  }
  console.log(`Inspection copies ready: ${id} (${images.length} previews)`);
}
