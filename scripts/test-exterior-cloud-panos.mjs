import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = process.env.PREVIEW_URL || "http://127.0.0.1:3000";
const prefix = "TULA/Panos/exterior-pano-v3/";
const browser = await chromium.launch({
  channel: "chrome", headless: true,
  args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const panoRequests = [];
  const failedPanoResponses = [];
  // Simulate deleting the generated local assets without touching any files.
  await page.route(/\/exterior-pano-v3\//, async (route) => {
    if (new URL(route.request().url()).origin === origin) return route.abort();
    return route.continue();
  });
  page.on("request", (request) => {
    if (/exterior-pano-v[23]/.test(request.url())) panoRequests.push(request.url());
  });
  page.on("response", (response) => {
    if (/exterior-pano-v[23]/.test(response.url()) && response.status() >= 400) {
      failedPanoResponses.push(`${response.status()} ${new URL(response.url()).pathname}`);
    }
  });
  await page.goto(`${origin}/exterior-walkthrough`, { waitUntil: "domcontentloaded", timeout: 180000 });
  const debug = page.locator("[data-exterior-pano-devtool]");
  await debug.waitFor({ timeout: 90000 });
  await page.waitForSelector(".psv-canvas-container canvas", { timeout: 90000 });
  const next = page.getByRole("button", { name: "Next pano", exact: true });
  await next.click({ timeout: 90000 });
  await page.waitForFunction(() => /Pano 2 \/ 251/.test(document.querySelector("[data-exterior-pano-devtool]")?.textContent || ""), null, { timeout: 60000 });
  await page.getByRole("button", { name: "Go back to previous pano", exact: true }).click({ timeout: 60000 });
  await page.waitForFunction(() => /Pano 1 \/ 251/.test(document.querySelector("[data-exterior-pano-devtool]")?.textContent || ""), null, { timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector('button[aria-label="Next pano"]')?.disabled, null, { timeout: 60000 });
  for (const frame of [123, 243, 244, 245, 246, 247, 248, 249, 250]) {
    const base = `${prefix}PANO.${String(frame).padStart(5, "0")}`;
    const keys = [`${base}/meta.json`, `${base}/preview.jpg`, `${base}/tiles/tile_15_7.jpg`];
    const signing = await page.request.post(`${origin}/api/sign-asset`, { data: { keys } });
    assert.equal(signing.status(), 200);
    const { urls } = await signing.json();
    const headers = { Origin: origin, Referer: `${origin}/` };
    const metadata = await page.request.get(urls[keys[0]], { headers });
    assert.equal(metadata.status(), 200);
    assert.equal((await metadata.json()).width, 12288);
    assert.equal((await page.request.get(urls[keys[1]], { headers })).status(), 200);
    assert.equal((await page.request.get(urls[keys[2]], { headers })).status(), 200);
  }
  const assetRequests = panoRequests.filter((url) => new URL(url).pathname.includes("/exterior-pano-v"));
  assert(assetRequests.some((url) => new URL(url).pathname.endsWith("/PANO.00000/meta.json")));
  assert(assetRequests.some((url) => new URL(url).pathname.endsWith("/PANO.00001/meta.json")));
  assert(panoRequests.some((url) => /\/tiles\/tile_\d+_\d+\.jpg/.test(url)));
  assert(assetRequests.every((url) => {
    const asset = new URL(url);
    return asset.protocol === "https:" && asset.origin !== origin && asset.pathname.startsWith(`/${prefix}`);
  }), "Exterior panos must all load from Cloudflare v3, never local files or v2");
  assert.deepEqual(failedPanoResponses, []);
  const preload = page.locator('link[rel="preload"][as="image"][href*="/TULA/Panos/exterior-pano-v3/PANO.00000/preview.jpg"]');
  assert(await preload.count() > 0, "Initial preview preload must use Cloudflare v3 too");
  await mkdir("tmp", { recursive: true });
  await page.screenshot({ path: "tmp/exterior-pano-v3-preview.png" });
  console.log(JSON.stringify({ status: "PASS", cloudPanoRequests: assetRequests.length, localAssetsBlocked: true, failedPanoResponses, navigation: "1 → 2 → 1 of 251", screenshot: "tmp/exterior-pano-v3-preview.png" }, null, 2));
} finally {
  await browser.close();
}
