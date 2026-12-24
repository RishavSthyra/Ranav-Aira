import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";

// Offline/read-only source inspection. No NAS/cloud writes or app asset edits.
const source = process.argv[2];
if (!source) throw new Error("Supply the original corrected PNG directory.");
const manifest = JSON.parse(await fs.readFile("data/interior-bareshell-48-plans-v2/manifest.json", "utf8"));
const assets = JSON.parse(await fs.readFile("data/unit-plan-assets.json", "utf8")).assets;
const output = await fs.mkdtemp(path.join(os.tmpdir(), "tula-minimap-alignment-"));
const index = [];
for (const plan of manifest.plans) {
  const tower = plan.representativeUnit[0], flat = plan.representativeUnit.slice(-2);
  const asset = assets.find(asset => asset.tower === tower && asset.flats.includes(flat) && asset.floorRange === plan.floorVariant);
  if (!asset) throw new Error(`No corrected image: ${plan.planId}`);
  const filename = path.join(output, `${plan.planId}.png`);
  const info = await sharp(path.join(source, path.basename(asset.source)))
    .resize({ width: 1600, height: 1600, fit: "inside" }).flatten({ background: "white" }).png().toFile(filename);
  index.push({ planId: plan.planId, width: info.width, height: info.height, path: filename, source: path.basename(asset.source) });
}
await fs.writeFile(path.join(output, "index.json"), JSON.stringify(index));
console.log(`Prepared ${index.length} plan inspection images: ${output}`);
const { stdout } = await promisify(execFile)("powershell", ["-NoProfile", "-File", "scripts/read-unit-plan-ocr.ps1", "-ImageIndex", path.join(output, "index.json")], { maxBuffer: 8 * 1024 * 1024 });
const ocr = JSON.parse(stdout.replace(/^\uFEFF/, ""));
await fs.writeFile(path.join(output, "ocr.json"), JSON.stringify(ocr, null, 2));
for (const plan of ocr) console.log(JSON.stringify({ planId: plan.planId, entry: plan.lines.filter(line => /flat|foyer/i.test(line.text)) }));
console.log(output);
