// Index the supplied AVIFs without renaming, recompressing, or modifying them.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import sharp from "sharp";

const folder = "Whispers of Trees - Web Pages 3000x2000 AVIF";
const root = process.cwd();
const files = (await readdir(path.join(root, "public", folder)))
  .filter(file => /\.avif$/i.test(file)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
if (files.length !== 82) throw new Error(`Expected 82 supplied pages, found ${files.length}`);
const pages = [];
for (const [index, file] of files.entries()) {
  if (Number(file.match(/^\d+/)?.[0]) !== index + 1) throw new Error(`Missing or duplicate page at ${file}`);
  const bytes = await readFile(path.join(root, "public", folder, file));
  const { width, height } = await sharp(bytes).metadata();
  // The supplied 293-unit Project Facts correction is kept at native resolution.
  const [expectedWidth, expectedHeight] = file === "006 - Project Facts - Right.avif"
    ? [1800, 1207] : [3000, 2000];
  if (width !== expectedWidth || height !== expectedHeight) throw new Error(`Unexpected artwork dimensions: ${file} is ${width}x${height}`);
  pages.push({ file, width, height, bytes: bytes.length, revision: createHash("sha256").update(bytes).digest("hex").slice(0, 16) });
}
await writeFile(path.join(root, "data", "brochure-pages.json"), JSON.stringify({ folder, pages }, null, 2) + "\n");
console.log(`Indexed ${pages.length} original AVIF pages; ${pages.reduce((sum, page) => sum + page.bytes, 0)} bytes.`);
