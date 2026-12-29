import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// QA only. Source pixels and generated runtime tiles are never overwritten.
const output = "output/aira-interior-v2";
await fs.mkdir(output, { recursive: true });
const dimensions = [];
for (const unit of ["4", "5"]) {
  const files = (await fs.readdir(`12k/${unit}`)).filter(file => /\.png$/i.test(file)).sort();
  const composite = [];
  for (const [index, file] of files.entries()) {
    const source = `12k/${unit}/${file}`;
    const meta = await sharp(source).metadata();
    dimensions.push({ unit, file, width: meta.width, height: meta.height });
    const image = await sharp(source).resize(900, 450).jpeg({ quality: 92 }).toBuffer();
    const label = Buffer.from(`<svg width="900" height="30"><rect width="900" height="30" fill="white"/><text x="12" y="22" font-family="Arial" font-size="20">Unit ${unit} - render ${index}</text></svg>`);
    composite.push({ input: label, left: (index % 2) * 900, top: Math.floor(index / 2) * 480 });
    composite.push({ input: image, left: (index % 2) * 900, top: Math.floor(index / 2) * 480 + 30 });
    await fs.writeFile(path.join(output, `unit-${unit}-${String(index).padStart(2, "0")}.jpg`), image);
  }
  await sharp({ create: { width: 1800, height: Math.ceil(files.length / 2) * 480, channels: 3, background: "white" } })
    .composite(composite).jpeg({ quality: 93 }).toFile(path.join(output, `unit-${unit}-sheet.jpg`));
}
await fs.writeFile(path.join(output, "source-dimensions.json"), JSON.stringify(dimensions, null, 2) + "\n");
console.log(JSON.stringify({ files: dimensions.length, dimensions: [...new Set(dimensions.map(item => `${item.width}x${item.height}`))], output }));
