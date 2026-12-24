import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const manifest = JSON.parse(await readFile("data/brochure-pages.json", "utf8"));
const pageImageSelector = `img[src*="${encodeURIComponent(manifest.folder)}"]`;
const output = await mkdtemp(path.join(tmpdir(), "tula-brochure-qa-"));
const browser = await chromium.launch({ headless: true, channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", error => errors.push(error.message));
try {
  await page.goto((process.env.TEST_ORIGIN || "http://localhost:3000") + "/project-overview", { waitUntil: "domcontentloaded", timeout: 120000 });
  const cover = page.getByAltText("Whispers of Trees - Cover - Left", { exact: true });
  await cover.waitFor();
  await page.waitForFunction(() => [...document.images].some(image => image.alt === "Whispers of Trees - Cover - Left" && image.complete && image.naturalWidth > 0));
  assert.equal(await page.locator(pageImageSelector).count(), 82);
  await page.screenshot({ path: path.join(output, "desktop-cover.png") });
  await page.getByRole("button", { name: "Turn page right" }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(output, "desktop-spread.png") });
  assert(await page.locator(pageImageSelector).evaluateAll(images => images.every(image => getComputedStyle(image).objectFit === "cover")));
  for (let turn = 0; turn < 3; turn++) {
    await page.getByRole("button", { name: "Turn page right" }).click();
    await page.waitForTimeout(1200);
  }
  await page.waitForFunction(() => [...document.images].some(image => image.alt === "About Tula Properties - Right" && image.complete && image.naturalWidth > 0));
  await page.screenshot({ path: path.join(output, "desktop-pages-9-10.png") });
  // Confirm a second visit to already-warmed artwork is served from HTTP cache.
  const src = await cover.getAttribute("src");
  const cache = await page.evaluate(async src => {
    const response = await fetch(src, { cache: "force-cache" });
    await response.arrayBuffer();
    const again = await fetch(src, { cache: "force-cache" });
    await again.arrayBuffer();
    await new Promise(resolve => setTimeout(resolve, 100));
    const entry = performance.getEntriesByName(new URL(src, location.href).href).filter(item => item.initiatorType === "fetch").at(-1);
    return { status: response.status, cacheControl: response.headers.get("cache-control"), transferSize: entry?.transferSize, entries: performance.getEntriesByName(new URL(src, location.href).href).map(item => ({ type: item.initiatorType, transfer: item.transferSize })) };
  }, src);
  assert.equal(cache.status, 200);
  assert.match(cache.cacheControl, /max-age=86400/);
  console.log(JSON.stringify(cache));
  assert.equal(cache.transferSize, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("TULA Whispers of Trees brochure", { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, "mobile-cover.png") });
  const plan = page.getByAltText("Tower A Flat 01 - Ground + Even Floors - Left", { exact: true });
  await plan.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.images].some(image => image.alt === "Tower A Flat 01 - Ground + Even Floors - Left" && image.complete && image.naturalWidth > 0));
  const box = await plan.boundingBox();
  assert(Math.abs(box.width / box.height - manifest.pages[30].width / manifest.pages[30].height) < .01);
  await page.screenshot({ path: path.join(output, "mobile-floorplan.png") });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ pages: 82, cache, screenshots: output, errors }, null, 2));
} finally { await browser.close(); }
