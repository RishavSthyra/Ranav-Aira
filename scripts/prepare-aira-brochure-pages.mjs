import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

// Render complete PDF pages, including vector text, masks and overlapping images.
// Extracting individual embedded images would lose the brochure's composition.
const source = process.argv[2];
if (!source || !/\.pdf$/i.test(source)) throw new Error("Usage: node scripts/prepare-aira-brochure-pages.mjs <source.pdf> [--render-only]");
const project = process.cwd();
const input = path.resolve(source);
const folder = "brochures/aira-midnight-v5-updated-renders";
const output = path.join(project, "public", folder);
const work = path.join(project, "tmp/pdfs/aira-midnight-v5-updated-renders");
const review = path.join(project, "output/pdf/aira-midnight-v5-updated-renders-review");
const renderOnly = process.argv.includes("--render-only");
const longEdge = 2400;
// 2400px plus full chroma keeps fine typography legible; quality 66/effort 5
// produces a much smaller web deck than the old 3000px/quality-80 print previews.
const encoding = { quality: 66, effort: 5, chromaSubsampling: "4:4:4", bitdepth: 8 };
sharp.concurrency(2);
sharp.cache({ memory: 96, files: 0, items: 16 });

async function run(executable, args, progress = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { shell: false, windowsHide: true });
    let stdout = "", stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => {
      stderr += chunk;
      if (progress) process.stdout.write(chunk.toString());
    });
    child.on("error", reject);
    child.on("close", code => code === 0 ? resolve(stdout) : reject(new Error(`${executable} exited ${code}: ${stderr}`)));
  });
}

async function fileHash(file) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

const sourceStats = await stat(input);
const info = await run("pdfinfo", [input]);
const pageCount = Number(info.match(/^Pages:\s+(\d+)/m)?.[1]);
if (pageCount !== 40) throw new Error(`This brochure should have 40 pages, found ${pageCount}`);
const sourceSha256 = await fileHash(input);
await mkdir(work, { recursive: true });
await mkdir(review, { recursive: true });
const renderRegistration = { sourceSha256, longEdge, format: "uncompressed TIFF", crop: "PDF CropBox", fontAntialias: true, vectorAntialias: true };
const renderStamp = path.join(work, "render-source.json");
let cachedRender = false;
try {
  const previous = JSON.parse(await readFile(renderStamp, "utf8"));
  cachedRender = JSON.stringify(previous) === JSON.stringify(renderRegistration);
  for (let page = 1; cachedRender && page <= pageCount; page++) {
    const metadata = await sharp(path.join(work, `render-${String(page).padStart(2, "0")}.tif`)).metadata();
    cachedRender = Math.max(metadata.width, metadata.height) === longEdge;
  }
} catch { cachedRender = false; }
if (!cachedRender) {
  console.log(`Rendering all ${pageCount} pages at ${longEdge}px, preserving the complete visible page...`);
  await run("pdftoppm", ["-f", "1", "-l", String(pageCount), "-cropbox", "-scale-to", String(longEdge),
    "-aa", "yes", "-aaVector", "yes", "-tiff", "-tiffcompression", "none", "-progress", input, path.join(work, "render")], true);
  await writeFile(renderStamp, `${JSON.stringify(renderRegistration, null, 2)}\n`);
} else console.log("Verified existing lossless page renders; skipping PDF rasterization.");

async function contactSheets(entries, readImage, suffix) {
  const tileWidth = 320, imageHeight = 453, labelHeight = 30, gap = 12, columns = 5;
  for (let first = 0; first < entries.length; first += 10) {
    const batch = entries.slice(first, first + 10);
    const rows = Math.ceil(batch.length / columns);
    const width = gap + columns * (tileWidth + gap), height = gap + rows * (imageHeight + labelHeight + gap);
    const layers = [];
    for (const [index, entry] of batch.entries()) {
      const left = gap + (index % columns) * (tileWidth + gap), top = gap + Math.floor(index / columns) * (imageHeight + labelHeight + gap);
      const image = await sharp(readImage(entry)).resize(tileWidth, imageHeight, { fit: "contain", background: "#ffffff" }).png().toBuffer();
      const label = Buffer.from(`<svg width="${tileWidth}" height="${labelHeight}"><rect width="100%" height="100%" fill="#eeeeee"/><text x="10" y="21" font-family="sans-serif" font-size="16" fill="#222">Page ${entry.page}</text></svg>`);
      layers.push({ input: image, left, top }, { input: label, left, top: top + imageHeight });
    }
    await sharp({ create: { width, height, channels: 3, background: "#eeeeee" } }).composite(layers).png()
      .toFile(path.join(review, `${suffix}-${String(first + 1).padStart(2, "0")}-${String(first + batch.length).padStart(2, "0")}.png`));
  }
}

const pageNumbers = Array.from({ length: pageCount }, (_, index) => ({ page: index + 1 }));
await contactSheets(pageNumbers, entry => path.join(work, `render-${String(entry.page).padStart(2, "0")}.tif`), "source");
if (renderOnly) {
  console.log(`Rendered all ${pageCount} complete pages. Review sheets: ${review}`);
  process.exit(0);
}

await mkdir(output, { recursive: true });
let previousManifest;
try { previousManifest = JSON.parse(await readFile(path.join(output, "manifest.json"), "utf8")); } catch { /* New export. */ }
const pages = Array(pageCount);
let nextPage = 1;
await Promise.all(Array.from({ length: 2 }, async () => {
  while (nextPage <= pageCount) {
    const page = nextPage++;
    const file = `page-${String(page).padStart(3, "0")}.avif`;
    const target = path.join(output, file);
    const sourceImage = path.join(work, `render-${String(page).padStart(2, "0")}.tif`);
    const started = Date.now();
    const previous = previousManifest?.pages?.find(entry => entry.page === page);
    if (previous && previousManifest.source.sha256 === sourceSha256 &&
        JSON.stringify(previousManifest.encoding) === JSON.stringify(encoding) && previousManifest.longEdge === longEdge) {
      try {
        const metadata = await sharp(target).metadata();
        const hash = await fileHash(target);
        await sharp(target).raw().toBuffer();
        if (hash === previous.sha256 && metadata.width === previous.width && metadata.height === previous.height) {
          pages[page - 1] = previous;
          console.log(`${file}: verified existing AVIF; skipping recompression.`);
          continue;
        }
      } catch { /* Regenerate a missing, corrupt or incomplete page. */ }
    }
    await sharp(sourceImage).toColourspace("srgb").avif(encoding).toFile(target);
    const { data: reference, info: refInfo } = await sharp(sourceImage).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { data: decoded, info: decodedInfo } = await sharp(target).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (refInfo.width !== decodedInfo.width || refInfo.height !== decodedInfo.height || reference.length !== decoded.length)
      throw new Error(`${file}: page dimensions changed during compression`);
    let squared = 0;
    for (let index = 0; index < reference.length; index++) squared += (reference[index] - decoded[index]) ** 2;
    const psnrDb = squared ? 10 * Math.log10(255 ** 2 / (squared / reference.length)) : null;
    const metadata = await sharp(target).metadata();
    const bytes = (await stat(target)).size;
    if (metadata.compression !== "av1" || Math.max(decodedInfo.width, decodedInfo.height) !== longEdge)
      throw new Error(`${file}: invalid AVIF output`);
    if (psnrDb !== null && psnrDb < 35) throw new Error(`${file}: quality verification below 35dB (${psnrDb})`);
    pages[page - 1] = { page, file, src: `/${folder}/${file}`, width: decodedInfo.width, height: decodedInfo.height,
      bytes, sha256: await fileHash(target), psnrDb: psnrDb === null ? null : Number(psnrDb.toFixed(2)) };
    console.log(`${file}: ${decodedInfo.width}x${decodedInfo.height}, ${(bytes / 1024).toFixed(1)} KiB, ${psnrDb?.toFixed(2) ?? "lossless"}dB, ${((Date.now() - started) / 1000).toFixed(1)}s`);
  }
}));

const exportedFiles = (await readdir(output)).filter(file => /\.avif$/i.test(file)).sort();
if (exportedFiles.length !== pageCount || pages.some((page, index) => page.page !== index + 1)) throw new Error("Missing or duplicate exported pages");
const totalBytes = pages.reduce((sum, page) => sum + page.bytes, 0);
if (await fileHash(input) !== sourceSha256) throw new Error("Source PDF changed during extraction");
const manifest = { version: 1, source: { file: path.basename(input), bytes: sourceStats.size, sha256: sourceSha256 },
  folder, pageCount, longEdge, encoding, completePages: true, sourceModified: false, totalBytes, pages };
await writeFile(path.join(output, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
await contactSheets(pages, entry => path.join(output, entry.file), "avif");
console.log(`Verified all ${pageCount} AVIF pages: ${(totalBytes / 1024 / 1024).toFixed(2)} MiB total, ${(100 * (1 - totalBytes / sourceStats.size)).toFixed(2)}% smaller than the PDF. Output: ${output}`);
