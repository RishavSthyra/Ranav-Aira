import fs from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

// Read-only extraction/rendering helper; dependencies live in a temporary
// audit environment and are not added to the website's runtime dependencies.
const [runtime, input, output, renderPages = ""] = process.argv.slice(2);
if (!runtime || !input || !output) throw new Error("Usage: node scripts/audit-unit-plan-pdfs.mjs <temporary runtime> <PDF> <output folder> [pages to render, comma-separated]");
const require = createRequire(path.join(runtime, "package.json"));
const { createCanvas } = require("@napi-rs/canvas");
const { getDocument } = await import(pathToFileURL(path.join(runtime, "node_modules/pdfjs-dist/legacy/build/pdf.mjs")).href);
const pdf = await getDocument({ data: new Uint8Array(await fs.readFile(input)), useSystemFonts: true }).promise;
await fs.mkdir(output, { recursive: true });
const requestedPages = renderPages.split(",").map(Number);
const summary = [];
for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1 });
  const items = content.items.filter((item) => "str" in item).map((item) => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height }));
  const filename = `page-${String(pageNumber).padStart(3, "0")}`;
  await fs.writeFile(path.join(output, `${filename}.json`), JSON.stringify({ page: pageNumber, width: viewport.width, height: viewport.height, items }, null, 2));
  await fs.writeFile(path.join(output, `${filename}.txt`), items.map((item) => item.text).join("\n"));
  if (requestedPages.includes(pageNumber)) {
    const renderedViewport = page.getViewport({ scale: 2400 / Math.max(viewport.width, viewport.height) });
    const canvas = createCanvas(Math.ceil(renderedViewport.width), Math.ceil(renderedViewport.height));
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: renderedViewport }).promise;
    await fs.writeFile(path.join(output, `${filename}.png`), await canvas.encode("png"));
  }
  summary.push({ page: pageNumber, width: viewport.width, height: viewport.height, textItems: items.length, sample: items.map((item) => item.text).join(" ").slice(0, 350) });
  console.log(JSON.stringify(summary.at(-1)));
  page.cleanup();
}
await fs.writeFile(path.join(output, "summary.json"), JSON.stringify({ source: input, pages: summary }, null, 2));
await pdf.destroy();
