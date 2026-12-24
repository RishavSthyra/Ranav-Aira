import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import sharp from "sharp";

// Replace an entire supplied block/floor group by exact filename, never by
// filesystem order or a guessed flat number. Existing deck slots stay intact.
const [sourceFolder, blockInput, groupInput] = process.argv.slice(2);
if (!sourceFolder || !/^[A-D]$/i.test(blockInput ?? "") || !/^(even|odd)$/i.test(groupInput ?? "")) {
  throw new Error("Usage: node scripts/replace-brochure-floor-plan-pages.mjs <source folder> <A|B|C|D> <Even|Odd>");
}
const sourceRoot = path.resolve(sourceFolder);
const manifestPath = "public/brochure/floor-plans/manifest.json";
const entries = JSON.parse(await fs.readFile(manifestPath, "utf8"));
const targets = entries.filter(entry => entry.block === blockInput.toUpperCase() && entry.group.toLowerCase() === groupInput.toLowerCase());
const supplied = (await fs.readdir(sourceRoot)).filter(file => /\.png$/i.test(file)).sort();
const expected = targets.map(entry => path.basename(entry.source)).sort();
if (!targets.length || JSON.stringify(supplied) !== JSON.stringify(expected)) {
  throw new Error(`Supplied filenames must exactly match all ${targets.length} existing ${blockInput}/${groupInput} pages. No files were changed.`);
}

const encoding = { quality: 75, effort: 9, chromaSubsampling: "4:4:4" };
sharp.concurrency(2);
let next = 0;
const encoded = new Map();
// Finish encoding and validating every new page before replacing any artwork.
await Promise.all(Array.from({ length: 2 }, async () => {
  while (next < targets.length) {
    const entry = targets[next++];
    const source = await fs.readFile(path.join(sourceRoot, path.basename(entry.source)));
    const metadata = await sharp(source).metadata();
    // Native resolution, original alpha and full-chroma text; no crop/resize.
    const output = await sharp(source).avif(encoding).toBuffer();
    const decoded = await sharp(output).metadata();
    if (decoded.width !== metadata.width || decoded.height !== metadata.height || decoded.hasAlpha !== metadata.hasAlpha) {
      throw new Error(`Unexpected dimensions/alpha for ${entry.source}`);
    }
    encoded.set(entry.src, output);
    Object.assign(entry, {
      width: metadata.width,
      height: metadata.height,
      sourceBytes: source.length,
      avifBytes: output.length,
      sourceSha256: createHash("sha256").update(source).digest("hex"),
      encoding,
    });
    console.log(`Encoded ${path.basename(entry.src)}: ${source.length} -> ${output.length} bytes`);
  }
}));
for (const [src, output] of encoded) {
  const destination = path.resolve("public", `.${src}`);
  const allowedRoot = path.resolve("public/brochure/floor-plans") + path.sep;
  if (!destination.startsWith(allowedRoot) || !destination.endsWith(".avif")) throw new Error(`Invalid output: ${src}`);
  await fs.writeFile(destination, output);
}
await fs.writeFile(manifestPath, `${JSON.stringify(entries, null, 2)}\n`);
const inputBytes = targets.reduce((sum, entry) => sum + entry.sourceBytes, 0);
const outputBytes = targets.reduce((sum, entry) => sum + entry.avifBytes, 0);
console.log(`Replaced ${targets.length} exact brochure pages: ${inputBytes} -> ${outputBytes} bytes (${(100 - outputBytes / inputBytes * 100).toFixed(1)}% smaller). Page order and other artwork unchanged.`);
