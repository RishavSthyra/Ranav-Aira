import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Inspection only: originals and runtime tiles are never rewritten.
const output = "output/aira-interior-inspection";
await fs.mkdir(output, { recursive: true });
const root = "public/Interior Panos 12k";
for (const unit of await fs.readdir(root)) {
  const folders = (await fs.readdir(path.join(root, unit))).sort();
  const composite = [];
  for (let index = 0; index < folders.length; index++) {
    const image = await sharp(path.join(root, unit, folders[index], "preview.jpg"))
      .resize(600, 300).toBuffer();
    const heading = Buffer.from(`<svg width="600" height="30"><rect width="600" height="30" fill="#fff"/><text x="12" y="22" font-family="Arial" font-size="20">${unit.match(/unit[- ]+(\d)/i)?.[1]} — render ${index}</text></svg>`);
    composite.push({ input: heading, left: (index % 3) * 600, top: Math.floor(index / 3) * 330 });
    composite.push({ input: image, left: (index % 3) * 600, top: Math.floor(index / 3) * 330 + 30 });
  }
  await sharp({ create: { width: 1800, height: Math.ceil(folders.length / 3) * 330, channels: 3, background: "white" } })
    .composite(composite).png().toFile(path.join(output, `${unit}.png`));
}
for (const number of [101, 102, 103, 201, 202, 203]) {
  await sharp(`public/unit-plans/aira/v1/preview/flat-${number}.avif`).resize({ width: 1100 })
    .flatten({ background: "white" }).png().toFile(path.join(output, `plan-${number}.png`));
}
await sharp("public/unit-plans/aira/v1/preview/flat-104-204.avif").resize({ width: 1100 })
  .flatten({ background: "white" }).png().toFile(path.join(output, "plan-104-204.png"));
console.log(`Inspection sheets and floor-plan previews: ${output}`);
