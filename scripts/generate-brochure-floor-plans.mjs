import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Keep EVERY supplied PNG, including repeated artwork. Folder/file order is
// intentional: Block A -> D, Even -> Odd, natural source filename order.
const sourceDirectory = "public/Tula Final Floor Plants";
const outputDirectory = "public/brochure/floor-plans";
const entries = [];
const natural = new Intl.Collator("en", { numeric: true });
const resume = process.argv.includes("--resume");
sharp.concurrency(2);

for (const block of ["A", "B", "C", "D"]) {
  const blockDirectory = path.join(sourceDirectory, `${block} Tower`);
  const groups = (await fs.readdir(blockDirectory)).sort((a, b) => natural.compare(a.toLowerCase(), b.toLowerCase()));
  let number = 0;
  for (const group of groups) {
    const files = (await fs.readdir(path.join(blockDirectory, group)))
      .filter(file => /\.png$/i.test(file)).sort(natural.compare);
    for (const file of files) {
      number++;
      const source = path.join(`${block} Tower`, group, file).replaceAll("\\", "/");
      const filename = `${String(number).padStart(2, "0")}-${group.toLowerCase()}.avif`;
      entries.push({
        block, group, source,
        src: `/brochure/floor-plans/block-${block.toLowerCase()}/${filename}`,
        alt: `Block ${block} floor plan ${number} (${group.toLowerCase()} floor source)`,
      });
    }
  }
}

let next = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < entries.length) {
    const entry = entries[next++];
    const input = path.join(sourceDirectory, entry.source);
    const destination = path.join("public", entry.src);
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const metadata = await sharp(input).metadata();
    // Original resolution and 4:4:4 avoid degrading fine room dimensions.
    // No crop, text changes, deduplication or edits to the supplied files.
    let complete = false;
    // Opt-in resume is only for an interrupted run with these same settings.
    // Decode first so a partial AVIF can never be mistaken for a finished one.
    if (resume) {
      try {
        const output = await sharp(destination).metadata();
        const sourceFile = await fs.stat(input);
        const outputFile = await fs.stat(destination);
        if (output.width === metadata.width && output.height === metadata.height && outputFile.mtimeMs >= sourceFile.mtimeMs) {
          await sharp(destination).stats();
          complete = true;
        }
      } catch { /* Missing/unfinished outputs are encoded below. */ }
    }
    if (!complete) await sharp(input).avif({ quality: 70, effort: 7, chromaSubsampling: "4:4:4" }).toFile(destination);
    entry.width = metadata.width;
    entry.height = metadata.height;
    entry.sourceBytes = (await fs.stat(input)).size;
    entry.avifBytes = (await fs.stat(destination)).size;
    console.log(`${entry.src}: ${entry.sourceBytes} -> ${entry.avifBytes} bytes`);
  }
}));

await fs.writeFile(path.join(outputDirectory, "manifest.json"), `${JSON.stringify(entries, null, 2)}\n`);
const inputBytes = entries.reduce((sum, entry) => sum + entry.sourceBytes, 0);
const outputBytes = entries.reduce((sum, entry) => sum + entry.avifBytes, 0);
console.log(`Converted all ${entries.length} files: ${inputBytes} -> ${outputBytes} bytes (${(100 - outputBytes / inputBytes * 100).toFixed(1)}% smaller). Sources untouched.`);
