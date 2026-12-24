import fs from "node:fs/promises";
import sharp from "sharp";

const source = JSON.parse(await fs.readFile("data/aira-floor-plan-sources.json", "utf8"));
const output = "output/aira-balconies";
const registration = JSON.parse(await fs.readFile("data/aira-balcony-plan-points.json", "utf8"));
await fs.mkdir(output, { recursive: true });
const cellWidth = 560, cellHeight = 570;
const layers = [];
for (const [index, plan] of source.plans.entries()) {
  const src = `public/unit-plans/aira/v1/preview/${plan.slug}.avif`;
  await sharp(src).png().toFile(`${output}/${plan.slug}.png`);
  const meta = await sharp(src).metadata();
  const dots = Object.entries(registration.plans[plan.variantId]).map(([slot, [left, top]]) =>
    `<circle cx="${left / 100 * meta.width}" cy="${top / 100 * meta.height}" r="24" fill="#38bdf8" stroke="white" stroke-width="5"/><text x="${left / 100 * meta.width + 30}" y="${top / 100 * meta.height + 10}" font-family="Arial" font-weight="bold" font-size="38" fill="#052e47" stroke="white" stroke-width="1">${slot}</text>`).join("");
  const annotated = await sharp(src).composite([{ input: Buffer.from(`<svg width="${meta.width}" height="${meta.height}">${dots}</svg>`) }]).png().toBuffer();
  await fs.writeFile(`${output}/${plan.slug}-balconies.png`, annotated);
  const title = Buffer.from(`<svg width="560" height="36"><text x="20" y="27" font-family="Arial" font-size="20" fill="#17251e">${plan.variantId}</text></svg>`);
  const image = await sharp(annotated).resize(540, 520, { fit: "contain", background: "#eee9df" }).png().toBuffer();
  const left = (index % 3) * cellWidth, top = Math.floor(index / 3) * cellHeight;
  layers.push({ input: title, left, top }, { input: image, left: left + 10, top: top + 40 });
}
await sharp({ create: { width: cellWidth * 3, height: cellHeight * 3, channels: 3, background: "#eee9df" } })
  .composite(layers).png().toFile(`${output}/plans.png`);
console.log(`${output}/plans.png`);
